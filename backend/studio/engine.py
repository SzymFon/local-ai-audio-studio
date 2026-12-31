"""One queue, one loaded model at a time. Every model runs in its own process and Python environment."""
import json
import queue
import subprocess
import threading
import time
from pathlib import Path

from . import audio, config, db, models
from .registry import BY_ID


class JobCancelled(Exception):
    pass


class Worker:
    def __init__(self, model: dict):
        self.model, self.events = model, queue.Queue()
        self.log_path = config.LOGS / f"worker-{model['id']}.log"
        self.log = open(self.log_path, "w", encoding="utf-8")
        import os
        env = os.environ | {"HF_HUB_OFFLINE": "1", "TRANSFORMERS_OFFLINE": "1", "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1"}
        self.proc = subprocess.Popen(
            [str(config.runtime_python(model["runtime"])), str(config.WORKERS / model["worker"])],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.log, text=True, encoding="utf-8", env=env, creationflags=config.NO_WINDOW)
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self):
        for line in self.proc.stdout:
            try:
                self.events.put(json.loads(line))
            except ValueError:
                pass
        self.events.put({"event": "exit"})

    def send(self, **msg):
        try:
            self.proc.stdin.write(json.dumps(msg) + "\n")
            self.proc.stdin.flush()
        except OSError:
            pass  # the reader reports the exit

    def wait(self, final: str, cancelled, on_event=lambda e: None) -> dict:
        while True:
            if cancelled():
                raise JobCancelled
            try:
                e = self.events.get(timeout=0.2)
            except queue.Empty:
                continue
            if e["event"] == "error":
                raise RuntimeError(e["message"])
            if e["event"] == "exit":
                raise RuntimeError(f"The model process stopped unexpectedly. Details: {self.log_path}")
            on_event(e)
            if e["event"] == final:
                return e

    def stop(self):
        if self.proc.poll() is None:
            self.proc.kill()
            self.proc.wait(10)
        self.log.close()


class Engine:
    def __init__(self):
        self.worker: Worker | None = None
        self.info: dict = {}
        self.lock = threading.RLock()
        self.wake = threading.Event()
        self.cancelled: set[str] = set()
        self.current: str | None = None
        self.last_used = time.time()
        self.stopping = False

    def start(self):
        db.execute("UPDATE jobs SET status='failed', error='The studio was closed while this job was running', finished=? WHERE status='running'", time.time())
        self.thread = threading.Thread(target=self._loop, daemon=True)
        self.thread.start()

    def stop(self):
        self.stopping = True
        self.wake.set()
        if self.worker:
            self.worker.stop()

    def loaded(self) -> str | None:
        w = self.worker
        return w.model["id"] if w and w.proc.poll() is None else None

    def unload(self):
        with self.lock:
            if self.worker:
                self.worker.stop()
            self.worker, self.info = None, {}

    def submit(self, kind, model_id, project_id, params) -> dict:
        job = db.insert("jobs", kind=kind, model_id=model_id, project_id=project_id, params=params, status="queued", message="Waiting in queue")
        self.wake.set()
        return job

    def cancel(self, job_id) -> bool:
        if db.execute("UPDATE jobs SET status='cancelled', message='Cancelled', finished=? WHERE id=? AND status='queued'", time.time(), job_id):
            return True
        if self.current == job_id:
            self.cancelled.add(job_id)
            return True
        return False

    def _loop(self):
        while not self.stopping:
            job = db.one("SELECT * FROM jobs WHERE status='queued' ORDER BY created LIMIT 1")
            if not job:
                self.wake.wait(2)
                self.wake.clear()
                if self.worker and time.time() - self.last_used > db.settings()["idle_unload_seconds"]:
                    self.unload()
                continue
            if not db.execute("UPDATE jobs SET status='running', started=?, message='Starting' WHERE id=? AND status='queued'", time.time(), job["id"]):
                continue
            self.current = job["id"]
            try:
                with self.lock:
                    result = self._run(job)
                db.update("jobs", job["id"], status="done", progress=1, message="Done", result=result, finished=time.time())
            except JobCancelled:
                self.unload()
                db.update("jobs", job["id"], status="cancelled", message="Cancelled", finished=time.time())
            except Exception as e:
                if not self.stopping:
                    self.unload()
                    db.update("jobs", job["id"], status="failed", error=str(e), message="Failed", finished=time.time())
            finally:
                self.cancelled.discard(job["id"])
                self.current = None
                self.last_used = time.time()

    def _run(self, job) -> dict:
        model, p, jid = BY_ID[job["model_id"]], job["params"], job["id"]

        def cancelled():
            return jid in self.cancelled or self.stopping
        if not models.installed(model):
            raise RuntimeError(f"{model['name']} is not installed")
        if self.loaded() != model["id"]:
            self.unload()
            db.update("jobs", jid, message=f"Loading {model['name']}", progress=0.02)
            self.worker = Worker(model)
            self.worker.send(cmd="load", model_dir=str(models.model_dir(model)), options=model["options"], threads=int(db.settings()["cpu_threads"]))
            self.info = self.worker.wait("loaded", cancelled)
        out = config.OUTPUTS / time.strftime("%Y-%m") / jid
        out.mkdir(parents=True, exist_ok=True)
        items = [{"seed": p["seed"] + i, "path": str(out / f"{i + 1:02d}.wav")} for i in range(p["variations"])]
        ids = []

        def on_event(e):
            if e["event"] == "progress":
                db.update("jobs", jid, progress=0.05 + 0.93 * e["fraction"], message=e["message"])
            elif e["event"] == "file":
                ids.append(self._store(job, model, e, len(ids) + 1)["id"])
                db.update("jobs", jid, result={"asset_ids": ids})
        self.worker.send(**{k: v for k, v in p.items() if k in ("prompt", "negative_prompt", "text", "instruct", "language", "reference", "reference_text", "params")},
                         cmd="generate", duration=p.get("render_duration"), items=items)
        self.worker.wait("done", cancelled, on_event)
        if line_id := p.get("line_id"):
            db.update("lines", line_id, asset_id=ids[0])
        return {"asset_ids": ids}

    def _store(self, job, model, e, n) -> dict:
        p, path = job["params"], Path(e["path"])
        if e.get("level_db"):
            p = p | {"level_db": e["level_db"]}
        if p.get("loop"):
            data, sr = audio.read(path)
            data = data[:round((p["duration"] + p["loop_crossfade"]) * sr)]
            audio.write(path, audio.make_loop(data, sr, p["loop_crossfade"]), sr)
        info = audio.info(path)
        name = p["name"] if p["variations"] == 1 else f"{p['name']}_{n:02d}"
        return db.insert("assets", name=name, kind=job["kind"], category=p.get("category") or "", tags=p.get("tags") or [], project_id=job["project_id"],
                         format="wav", prompt=p.get("prompt") or p.get("text"), model_id=model["id"], params=p, seed=e["seed"],
                         license=model["license"]["name"], path=str(path), job_id=job["id"], saved=int(bool(p.get("line_id"))), **info)


engine = Engine()
