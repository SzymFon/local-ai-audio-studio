"""Install, verify and remove models. Files come only from the pinned official repositories."""
import hashlib
import json
import shutil
import subprocess
import threading
import time
from pathlib import Path

import httpx

from . import config
from .registry import BY_ID, MODELS

MANIFEST = json.loads(Path(__file__).with_name("manifest.json").read_text())
_state: dict[str, dict] = {}
_cancel: dict[str, threading.Event] = {}
_runtime_lock = threading.Lock()
_store_lock = threading.Lock()


class Cancelled(Exception):
    pass


def model_dir(m) -> Path:
    return config.MODELS / m["store"]


def _marker(m) -> Path:
    return config.MODELS / f".{m['id']}.installed"


def _requirements(runtime) -> list[Path]:
    base = config.WORKERS / "runtimes"
    return [p for p in (base / f"{runtime}.txt", base / f"{runtime}.overrides.txt") if p.exists()]


def _runtime_hash(runtime) -> str:
    return hashlib.sha256(b"".join(p.read_bytes() for p in _requirements(runtime))).hexdigest()


def runtime_ready(runtime) -> bool:
    ready = config.RUNTIMES / runtime / ".ready"
    return config.runtime_python(runtime).exists() and ready.exists() and ready.read_text() == _runtime_hash(runtime)


def installed(m) -> bool:
    return _marker(m).exists() and runtime_ready(m["runtime"]) and all(
        (model_dir(m) / f).exists() and (model_dir(m) / f).stat().st_size == i["size"] for f, i in MANIFEST[m["id"]].items())


def status(m) -> dict:
    ok = installed(m)
    s = _state.get(m["id"], {})
    if s.get("status") in ("installing", "failed"):
        return s
    return {"status": "installed" if ok else "available", "progress": 1 if ok else 0, "message": ""}


def size(m) -> int:
    return sum(i["size"] for i in MANIFEST[m["id"]].values())


def _ensure_runtime(m, report, cancel):
    rt = m["runtime"]
    with _runtime_lock:
        if runtime_ready(rt):
            return
        uv = config.uv()
        if not uv:
            raise RuntimeError("uv was not found. Install it from https://docs.astral.sh/uv/ and try again.")
        report(0, "Preparing the model's Python environment. This can take several minutes.")
        log = open(config.LOGS / f"runtime-{rt}.log", "w", encoding="utf-8")

        def run(*args):
            p = subprocess.Popen([uv, *args], stdout=log, stderr=log, creationflags=config.NO_WINDOW)
            while p.poll() is None:
                if cancel.is_set():
                    p.kill()
                    raise Cancelled
                time.sleep(0.3)
            if p.returncode:
                raise RuntimeError(f"Setting up the environment failed. Details: {log.name}")
        with log:
            if not config.runtime_python(rt).exists():
                run("venv", "--python", m.get("python", "3.11"), str(config.RUNTIMES / rt))
            args = ["pip", "install", "--python", str(config.runtime_python(rt)), "-r", str(_requirements(rt)[0])]
            if len(_requirements(rt)) > 1:
                args += ["--overrides", str(_requirements(rt)[1])]
            if m["device"] == "cuda":
                args += ["--torch-backend", "cu128"]
            run(*args)
        (config.RUNTIMES / rt / ".ready").write_text(_runtime_hash(rt))


def _verify(path: Path, info: dict, cancel) -> bool:
    h = hashlib.sha256() if info["sha256"] else hashlib.sha1(b"blob %d\0" % info["size"])
    with open(path, "rb") as f:
        while chunk := f.read(1 << 22):
            if cancel.is_set():
                raise Cancelled
            h.update(chunk)
    return h.hexdigest() == (info["sha256"] or info["blob"])


def _download(m, report, cancel):
    files, total, done = MANIFEST[m["id"]], size(m), 0
    for name, info in files.items():
        dest = model_dir(m) / name
        if dest.exists() and dest.stat().st_size == info["size"]:
            done += info["size"]
            continue
        dest.parent.mkdir(parents=True, exist_ok=True)
        part = dest.with_name(dest.name + ".part")
        url = f"https://huggingface.co/{m['repo']}/resolve/{m['revision']}/{name}"
        for attempt in range(6):
            have = part.stat().st_size if part.exists() else 0
            if have >= info["size"]:
                break
            try:
                headers = {"Range": f"bytes={have}-"} if have else {}
                with httpx.stream("GET", url, headers=headers, follow_redirects=True, timeout=60) as r:
                    r.raise_for_status()
                    if have and r.status_code != 206:
                        have = 0
                    with open(part, "ab" if have else "wb") as f:
                        for chunk in r.iter_bytes(1 << 20):
                            if cancel.is_set():
                                raise Cancelled
                            f.write(chunk)
                            have += len(chunk)
                            report((done + have) / total * 0.98, f"Downloading {Path(name).name}")
                break
            except httpx.HTTPError as e:
                if attempt == 5 or (isinstance(e, httpx.HTTPStatusError) and e.response.status_code < 500):
                    raise RuntimeError(f"Download of {name} failed: {e}") from e
                time.sleep(2 ** attempt)
        report((done + info["size"]) / total * 0.98, f"Checking {Path(name).name}")
        if part.stat().st_size != info["size"] or not _verify(part, info, cancel):
            part.unlink()
            raise RuntimeError(f"{name} did not match its published checksum and was deleted. Try again.")
        part.replace(dest)
        done += info["size"]


def install(model_id: str):
    m = BY_ID[model_id]
    if _state.get(model_id, {}).get("status") == "installing" or installed(m):
        return
    need = sum(i["size"] for f, i in MANIFEST[model_id].items() if not (model_dir(m) / f).exists())
    if shutil.disk_usage(config.DATA).free < need + 12e9:
        raise ValueError("Not enough free disk space for this model and its environment")
    cancel = _cancel[model_id] = threading.Event()

    def report(p, msg):
        _state[model_id] = {"status": "installing", "progress": p, "message": msg}
    report(0, "Waiting")

    def work():
        try:
            _ensure_runtime(m, report, cancel)
            with _store_lock:
                _download(m, report, cancel)
            _marker(m).write_text(m["revision"])
            _state.pop(model_id, None)
        except Cancelled:
            _state.pop(model_id, None)
        except Exception as e:
            _state[model_id] = {"status": "failed", "progress": 0, "message": str(e)}
    threading.Thread(target=work, daemon=True).start()


def cancel_install(model_id: str):
    if model_id in _cancel:
        _cancel[model_id].set()


def remove(model_id: str):
    """Delete the files no other installed model needs. The Python environment stays for a quick reinstall."""
    m = BY_ID[model_id]
    keep = {f for o in MODELS if o["id"] != model_id and o["store"] == m["store"] and _marker(o).exists() for f in o["files"]}
    _marker(m).unlink(missing_ok=True)
    _state.pop(model_id, None)
    for f in m["files"]:
        for p in (model_dir(m) / f, model_dir(m) / (f + ".part"), model_dir(m) / (f + ".xnnwc")):  # the last is LiteRT's weight cache
            if f not in keep:
                p.unlink(missing_ok=True)
