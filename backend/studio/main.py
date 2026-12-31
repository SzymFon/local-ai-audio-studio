import csv
import io
import json
import random
import re
import shutil
import subprocess
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

import anyio
import psutil
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import audio, config, db, models, unity
from .engine import engine
from .registry import BY_ID, MODELS, NOT_INTEGRATED, validate


@asynccontextmanager
async def lifespan(_):
    engine.start()
    yield
    engine.stop()


app = FastAPI(title="Local AI Audio Studio", version="1.0", lifespan=lifespan,
              description="Generate, edit and export game audio with models that run on this computer. Generation calls return a job; "
                          "poll `GET /api/jobs/{id}?wait=30` until its status is done, failed or cancelled.")
LOCAL = {"127.0.0.1", "localhost"}


@app.middleware("http")
async def local_only(request: Request, call_next):
    """Refuse other sites' pages: this API can write files on the computer."""
    host = request.headers.get("host", "").rsplit(":", 1)[0]
    origin = request.headers.get("origin")
    if host not in LOCAL or (origin and urlparse(origin).hostname not in LOCAL):
        return JSONResponse({"detail": "Only this computer can use the studio"}, 403)
    return await call_next(request)


@app.exception_handler(ValueError)
async def value_error(_, e):
    return JSONResponse({"detail": str(e)}, 422)


@app.exception_handler(unity.Conflict)
async def conflict(_, e):
    return JSONResponse({"detail": "Files with these names already exist. Nothing was written.", "conflicts": e.files}, 409)


def need(table, id):
    row = db.one(f"SELECT * FROM {table} WHERE id=?", id)
    if not row:
        raise HTTPException(404, f"No {table[:-1]} with id {id}")
    return row


# ---------- system ----------
@app.get("/api/health", tags=["System"])
def health():
    return {"app": "local-ai-audio-studio", "ok": True}


@app.get("/api/system", tags=["System"])
def system():
    gpu = None
    try:
        r = subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total,memory.used,driver_version", "--format=csv,noheader,nounits"],
                           capture_output=True, text=True, timeout=5, creationflags=config.NO_WINDOW)
        name, total, used, driver = [x.strip() for x in r.stdout.splitlines()[0].split(",")]
        gpu = {"name": name, "vram_total_mb": int(total), "vram_used_mb": int(used), "driver": driver}
    except (OSError, IndexError, ValueError, subprocess.TimeoutExpired):
        pass
    mem, disk = psutil.virtual_memory(), shutil.disk_usage(config.DATA)
    return {"gpu": gpu, "ram_total": mem.total, "ram_available": mem.available, "disk_free": disk.free, "cpu_threads": psutil.cpu_count(),
            "ffmpeg": bool(config.ffmpeg()), "uv": bool(config.uv()), "data_dir": str(config.DATA),
            "loaded_model": engine.loaded(), "loaded_info": engine.info}


class Settings(BaseModel):
    idle_unload_seconds: int | None = Field(None, ge=10, le=86400)
    cpu_threads: int | None = Field(None, ge=1, le=64)
    default_format: Literal["wav", "ogg"] | None = None
    default_sample_rate: Literal[0, 22050, 44100, 48000] | None = None


@app.get("/api/settings", tags=["System"])
def get_settings():
    return db.settings()


@app.patch("/api/settings", tags=["System"])
def patch_settings(s: Settings):
    db.set_settings(s.model_dump(exclude_none=True))
    return db.settings()


# ---------- models ----------
def model_view(m):
    vram = m["vram_gb"]
    gpu_total = _gpu_total()
    fits = m["device"] == "cpu" or gpu_total >= vram * 1024
    view = {k: v for k, v in m.items() if k not in ("files", "worker", "options", "store")}
    return view | models.status(m) | {"size": models.size(m), "loaded": engine.loaded() == m["id"], "compatible": fits,
                                      "compatibility": "Runs on the processor" if m["device"] == "cpu" else
                                      (f"Fits this graphics card ({gpu_total / 1024:.0f} GB)" if fits else f"Needs a CUDA card with about {vram} GB")}


_gpu_cache = [0.0, 0]


def _gpu_total():
    if time.time() - _gpu_cache[0] > 300:
        g = system()["gpu"]
        _gpu_cache[:] = [time.time(), g["vram_total_mb"] if g else 0]
    return _gpu_cache[1]


def get_model(id):
    if id not in BY_ID:
        raise HTTPException(404, f"No model with id {id}")
    return BY_ID[id]


@app.get("/api/models", tags=["Models"])
def list_models():
    return {"models": [model_view(m) for m in MODELS], "not_integrated": NOT_INTEGRATED}


class InstallRequest(BaseModel):
    accept_license: bool = Field(description="Must be true: the user has read and accepted the model's licence")


@app.post("/api/models/{id}/install", tags=["Models"])
def install_model(id: str, r: InstallRequest):
    m = get_model(id)
    if not r.accept_license:
        raise ValueError(f"Accept the {m['license']['name']} before downloading")
    models.install(id)
    return model_view(m)


@app.post("/api/models/{id}/cancel-install", tags=["Models"])
def cancel_install(id: str):
    models.cancel_install(get_model(id)["id"])
    return {"ok": True}


@app.delete("/api/models/{id}", tags=["Models"])
def remove_model(id: str):
    m = get_model(id)
    if db.one("SELECT id FROM jobs WHERE model_id=? AND status IN ('queued','running')", id):
        raise HTTPException(409, "This model has unfinished jobs. Cancel them first.")
    if models.status(m)["status"] == "installing":
        raise HTTPException(409, "This model is still downloading. Cancel the download first.")
    # The processor models share files, so any loaded one from the same set must be released.
    if (loaded := engine.loaded()) and BY_ID[loaded]["store"] == m["store"]:
        engine.unload()
    models.remove(id)
    return model_view(m)


@app.post("/api/models/unload", tags=["Models"])
def unload():
    if engine.current:
        raise HTTPException(409, "A job is running. Cancel it before unloading the model.")
    engine.unload()
    return {"ok": True}


# ---------- generation ----------
class Common(BaseModel):
    model_id: str
    project_id: str | None = None
    name: str | None = Field(None, max_length=100)
    category: str = ""
    tags: list[str] = []
    variations: int = Field(1, ge=1, le=8)
    seed: int | None = Field(None, ge=0, le=2**31 - 10, description="Omit for a random seed. Variations use seed, seed+1, ...")
    params: dict[str, float] = Field({}, description="Only keys listed in the model's `params`")


class SoundRequest(Common):
    prompt: str = Field(min_length=2, max_length=2000)
    negative_prompt: str = ""
    duration: float
    loop: bool = Field(False, description="Fold the tail over the start so the result repeats without a gap")
    loop_crossfade: float = Field(1.0, ge=0.05, le=10)


class SpeechRequest(Common):
    text: str = Field(min_length=1, max_length=2000)
    language: str
    voice_id: str | None = None


class DesignRequest(Common):
    text: str = Field(min_length=10, max_length=600, description="What the preview says. It becomes the voice's reference text.")
    language: str
    instruct: str = Field(min_length=5, max_length=2000, description="Description of the voice")


def slug(text):
    return "_".join(re.findall(r"\w+", text.lower())[:6])[:60] or "sound"


def submit(kind, r: Common, extra: dict, name_from: str):
    m = get_model(r.model_id)
    if kind not in m["kinds"]:
        raise ValueError(f"{m['name']} cannot generate {kind}")
    params = validate(m, r.params)
    if not models.installed(m):
        raise HTTPException(409, f"{m['name']} is not installed. Install it in Model Manager.")
    if r.project_id:
        need("projects", r.project_id)
    p = dict(name=(r.name or "").strip() or slug(name_from), category=r.category, tags=r.tags, variations=r.variations,
             seed=random.randrange(2**31 - 10) if r.seed is None else r.seed, params=params, **extra)
    return engine.submit(kind, m["id"], r.project_id, p)


def check_language(m, language):
    if language not in m["languages"]:
        raise ValueError(f"{m['name']} does not support this language ({language}). Supported: {', '.join(m['languages'].values())}")


def check_text(m, text):
    if len(text) > m["max_chars"]:
        raise ValueError(f"{m['name']} takes up to {m['max_chars']} characters at a time. Split this into shorter lines.")


def sound(kind, r: SoundRequest):
    m = get_model(r.model_id)
    if kind not in m["kinds"]:
        raise ValueError(f"{m['name']} cannot generate {kind}")
    render = r.duration + (r.loop_crossfade if r.loop else 0)
    if not m["min_seconds"] <= r.duration or render > m["max_seconds"]:
        raise ValueError(f"{m['name']} supports {m['min_seconds']} to {m['max_seconds']} seconds, including the loop crossfade")
    if r.loop and r.loop_crossfade >= r.duration:
        raise ValueError("The loop crossfade must be shorter than the sound")
    if r.negative_prompt.strip() and not m["negative_prompt"]:
        raise ValueError(f"{m['name']} does not support a negative prompt")
    if r.negative_prompt.strip() and validate(m, r.params)["cfg_scale"] <= 1:
        raise ValueError("A negative prompt only works with Prompt guidance above 1. Raise it (3 is a good start) or clear the negative prompt.")
    if r.loop:
        render += m.get("loop_tail", 0)  # this model ends tracks with a fade and silence; the engine cuts it off before it makes the loop
    return submit(kind, r, dict(prompt=r.prompt.strip(), negative_prompt=r.negative_prompt.strip(), duration=r.duration, render_duration=render,
                                loop=r.loop, loop_crossfade=r.loop_crossfade), r.prompt)


@app.post("/api/generate/sfx", tags=["Generate"])
def generate_sfx(r: SoundRequest):
    return sound("sfx", r)


@app.post("/api/generate/music", tags=["Generate"])
def generate_music(r: SoundRequest):
    return sound("music", r)


@app.post("/api/generate/ambience", tags=["Generate"])
def generate_ambience(r: SoundRequest):
    return sound("ambience", r)


@app.post("/api/generate/speech", tags=["Generate"])
def generate_speech(r: SpeechRequest, line_id: str | None = Query(None, include_in_schema=False)):
    m = get_model(r.model_id)
    if "speech" not in m["kinds"]:
        raise ValueError(f"{m['name']} cannot generate dialogue")
    check_language(m, r.language)
    check_text(m, r.text)
    extra = dict(text=r.text.strip(), language=r.language, voice_id=r.voice_id)
    if r.voice_id:
        v = need("voices", r.voice_id)
        foreign = m["options"].get("transcript") == "same-language" and v["profile"].get("language") != r.language
        extra |= dict(reference=v["reference_path"], reference_text="" if foreign else v["reference_text"])
    elif m["requires_reference"]:
        raise ValueError(f"{m['name']} needs a voice profile")
    if line_id:
        extra["line_id"] = line_id
    return submit("speech", r, extra, r.text)


@app.post("/api/generate/voice-design", tags=["Generate"])
def generate_voice(r: DesignRequest):
    m = get_model(r.model_id)
    if "voice-design" not in m["kinds"]:
        raise ValueError(f"{m['name']} cannot design voices")
    check_language(m, r.language)
    return submit("voice-design", r, dict(text=r.text.strip(), language=r.language, instruct=r.instruct.strip()), r.name or "voice")


# ---------- jobs ----------
@app.get("/api/jobs", tags=["Jobs"])
def list_jobs(status: str | None = None, active: bool = False, limit: int = Query(50, le=500)):
    if active:
        return db.query("SELECT * FROM jobs WHERE status IN ('queued','running') ORDER BY created")
    if status:
        return db.query("SELECT * FROM jobs WHERE status=? ORDER BY created DESC LIMIT ?", status, limit)
    return db.query("SELECT * FROM jobs ORDER BY created DESC LIMIT ?", limit)


@app.get("/api/jobs/{id}", tags=["Jobs"])
async def get_job(id: str, wait: float = Query(0, ge=0, le=60, description="Hold the request up to this many seconds until the job ends")):
    end = time.time() + wait
    while True:
        job = need("jobs", id)
        if job["status"] not in ("queued", "running") or time.time() >= end:
            break
        await anyio.sleep(0.3)
    ids = (job["result"] or {}).get("asset_ids", [])
    return job | {"assets": [asset_view(a) for i in ids if (a := db.one("SELECT * FROM assets WHERE id=?", i))]}


@app.post("/api/jobs/{id}/cancel", tags=["Jobs"])
def cancel_job(id: str):
    need("jobs", id)
    if not engine.cancel(id):
        raise HTTPException(409, "This job has already ended")
    return {"ok": True}


# ---------- assets ----------
def asset_view(a):
    versions = db.query("SELECT * FROM versions WHERE asset_id=? ORDER BY created", a["id"])
    latest = versions[-1] if versions else a
    return a | {"favorite": bool(a["favorite"]), "saved": bool(a["saved"]), "versions": versions, "current_path": latest["path"],
                "duration": latest["duration"], "original_duration": a["duration"]}


def source(a, version=None) -> dict:
    """The original for 'original', a chosen version by id, else the newest version."""
    if version == "original":
        return a
    if version:
        v = db.one("SELECT * FROM versions WHERE id=? AND asset_id=?", version, a["id"])
        if not v:
            raise HTTPException(404, "No such version")
        return v
    return db.one("SELECT * FROM versions WHERE asset_id=? ORDER BY created DESC LIMIT 1", a["id"]) or a


@app.get("/api/assets", tags=["Library"])
def search_assets(q: str = "", kind: str = "", category: str = "", tag: str = "", folder: str | None = None, project_id: str | None = None,
                  favorite: bool = False, saved: Literal["true", "false", "all"] = "true", limit: int = Query(200, le=1000), offset: int = 0):
    where, args = ["1=1"], []
    if saved != "all":
        where.append("saved=?"), args.append(int(saved == "true"))
    for col, val in (("kind", kind), ("category", category), ("project_id", project_id)):
        if val:
            where.append(f"{col}=?"), args.append(val)
    if folder is not None:
        where.append("folder=?"), args.append(folder)
    if favorite:
        where.append("favorite=1")
    if tag:
        where.append("tags LIKE ?"), args.append(f'%"{tag}"%')
    for word in q.split():
        where.append("(name LIKE ? OR prompt LIKE ? OR tags LIKE ? OR category LIKE ?)"), args.extend([f"%{word}%"] * 4)
    rows = db.query(f"SELECT * FROM assets WHERE {' AND '.join(where)} ORDER BY created DESC LIMIT ? OFFSET ?", *args, limit, offset)
    return [asset_view(a) for a in rows]


@app.get("/api/assets-facets", tags=["Library"])
def facets():
    """Categories, folders and tags in use, for filters."""
    rows = db.query("SELECT DISTINCT category, folder, tags FROM assets")
    return {"categories": sorted({r["category"] for r in rows if r["category"]}), "folders": sorted({r["folder"] for r in rows if r["folder"]}),
            "tags": sorted({t for r in rows for t in r["tags"] or []})}


@app.get("/api/assets/{id}", tags=["Library"])
def get_asset(id: str):
    return asset_view(need("assets", id))


class AssetPatch(BaseModel):
    ids: list[str] = Field(min_length=1)
    name: str | None = Field(None, min_length=1, max_length=100, description="With several ids, a number is added")
    category: str | None = None
    tags: list[str] | None = None
    folder: str | None = None
    project_id: str | None = None
    favorite: bool | None = None
    saved: bool | None = None


@app.patch("/api/assets", tags=["Library"])
def patch_assets(r: AssetPatch):
    changes = r.model_dump(exclude_unset=True, exclude={"ids"})
    if changes.get("project_id"):
        need("projects", changes["project_id"])
    for i in r.ids:
        need("assets", i)
    for n, i in enumerate(r.ids, 1):
        c = {k: int(v) if isinstance(v, bool) else v for k, v in changes.items()}
        if r.name and len(r.ids) > 1:
            c["name"] = f"{r.name}_{n:02d}"
        db.update("assets", i, **c)
    return [get_asset(i) for i in r.ids]


class Ids(BaseModel):
    ids: list[str] = Field(min_length=1)


@app.post("/api/assets/delete", tags=["Library"])
def delete_assets(r: Ids):
    rows = [need("assets", i) for i in r.ids]
    for a in rows:
        for x in [a, *db.query("SELECT * FROM versions WHERE asset_id=?", a["id"])]:
            p = Path(x["path"]).resolve()
            if p.is_relative_to(config.OUTPUTS.resolve()):
                p.unlink(missing_ok=True)
        db.execute("UPDATE lines SET asset_id=NULL WHERE asset_id=?", a["id"])
        db.execute("DELETE FROM assets WHERE id=?", a["id"])
    return {"deleted": len(rows)}


@app.get("/api/assets/{id}/file", tags=["Library"])
def asset_file(id: str, version: str | None = None, download: bool = False):
    a = need("assets", id)
    return FileResponse(source(a, version)["path"], media_type="audio/wav", filename=f"{unity.safe_name(a['name'])}.wav" if download else None)


@app.get("/api/assets/{id}/peaks", tags=["Library"])
def asset_peaks(id: str, version: str | None = None, n: int = Query(600, ge=10, le=4000)):
    return audio.peaks(source(need("assets", id), version)["path"], n)


class Edits(BaseModel):
    trim_start: float | None = Field(None, ge=0)
    trim_end: float | None = Field(None, gt=0)
    strip_silence: bool = False
    silence_db: float = Field(-50, ge=-90, le=-10)
    reverse: bool = False
    channels: Literal[1, 2] | None = None
    loop_crossfade: float | None = Field(None, ge=0, le=30)
    gain_db: float = Field(0, ge=-60, le=24)
    normalize: Literal["peak", "loudness"] | None = None
    normalize_target: float | None = Field(None, ge=-60, le=0, description="dBFS for peak (default -1), LUFS for loudness (default -16)")
    fade_in: float = Field(0, ge=0)
    fade_out: float = Field(0, ge=0)
    sample_rate: Literal[22050, 32000, 44100, 48000] | None = None


class EditRequest(BaseModel):
    edits: Edits
    label: str = Field("Edit", max_length=80)
    base: str = Field("original", description="'original' or a version id")


@app.post("/api/assets/{id}/edit", tags=["Audio"])
def edit_asset(id: str, r: EditRequest):
    a = need("assets", id)
    edits = r.edits.model_dump(exclude_none=True)
    data, sr = audio.process(*audio.read(source(a, r.base)["path"]), edits)
    if not len(data):
        raise ValueError("Nothing would be left after this edit")
    vid = db.new_id()
    path = Path(a["path"]).with_name(f"{Path(a['path']).stem}.{vid}.wav")
    audio.write(path, data, sr)
    db.insert("versions", id=vid, asset_id=id, label=r.label, path=str(path), edits=edits | {"base": r.base}, **audio.info(path))
    return get_asset(id)


@app.delete("/api/assets/{id}/versions/{version}", tags=["Audio"])
def delete_version(id: str, version: str):
    v = source(need("assets", id), version)
    Path(v["path"]).unlink(missing_ok=True)
    db.execute("DELETE FROM versions WHERE id=?", v["id"])
    return get_asset(id)


class Derived(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    project_id: str | None = None


class CrossfadeRequest(Derived):
    first: str
    second: str
    seconds: float = Field(1, ge=0, le=30)


class Layer(BaseModel):
    asset_id: str
    gain_db: float = Field(0, ge=-60, le=12)
    offset: float = Field(0, ge=0)
    loop: bool = True


class MixRequest(Derived):
    layers: list[Layer] = Field(min_length=1, max_length=12)
    duration: float = Field(ge=1, le=600)
    loop_crossfade: float = Field(0, ge=0, le=30)


def derived(kind, r: Derived, data, sr, sources, params):
    path = config.OUTPUTS / time.strftime("%Y-%m") / f"{db.new_id()}.wav"
    path.parent.mkdir(parents=True, exist_ok=True)
    audio.write(path, data, sr)
    a = db.insert("assets", name=r.name, kind=kind, category=sources[0]["category"], project_id=r.project_id, format="wav", saved=1, path=str(path),
                  prompt=" + ".join(s["name"] for s in sources), license="; ".join(sorted({s["license"] or "" for s in sources})),
                  model_id="+".join(sorted({s["model_id"] or "" for s in sources})), params=params, **audio.info(path))
    return asset_view(a)


@app.post("/api/audio/crossfade", tags=["Audio"])
def crossfade(r: CrossfadeRequest):
    a, b = need("assets", r.first), need("assets", r.second)
    (da, sa), (dbb, sb) = audio.read(source(a)["path"]), audio.read(source(b)["path"])
    dbb = audio.resample(dbb, sb, sa)
    if da.shape[1] != dbb.shape[1]:
        da, dbb = (audio.process(x, sa, {"channels": 2})[0] for x in (da, dbb))
    return derived(a["kind"], r, audio.crossfade(da, dbb, sa, r.seconds), sa, [a, b], r.model_dump())


@app.post("/api/audio/mix", tags=["Audio"])
def mix(r: MixRequest):
    assets = [need("assets", x.asset_id) for x in r.layers]
    layers = [(*audio.read(source(a)["path"]), x.gain_db, x.offset, x.loop) for a, x in zip(assets, r.layers)]
    return derived("ambience", r, audio.mix(layers, r.duration, loop_crossfade=r.loop_crossfade), 44100, assets, r.model_dump())


# ---------- projects and export ----------
class Project(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    unity_path: str | None = None
    destinations: dict[str, str] = {}


def project_values(p: Project):
    return dict(name=p.name.strip(), unity_path=str(unity.check_project(p.unity_path)) if p.unity_path else None,
                destinations=unity.check_destinations(p.destinations))


@app.get("/api/projects", tags=["Projects"])
def list_projects():
    return db.query("SELECT p.*, (SELECT COUNT(*) FROM assets a WHERE a.project_id=p.id AND a.saved=1) AS asset_count, "
                    "(SELECT COUNT(*) FROM lines l WHERE l.project_id=p.id) AS line_count FROM projects p ORDER BY created DESC")


@app.post("/api/projects", tags=["Projects"])
def create_project(p: Project):
    return db.insert("projects", **project_values(p))


@app.put("/api/projects/{id}", tags=["Projects"])
def update_project(id: str, p: Project):
    need("projects", id)
    return db.update("projects", id, **project_values(p))


@app.delete("/api/projects/{id}", tags=["Projects"])
def delete_project(id: str):
    """Removes the project and its dialogue lines. Its sounds stay in the library; the Unity folder is not touched."""
    need("projects", id)
    for t in ("assets", "voices"):
        db.execute(f"UPDATE {t} SET project_id=NULL WHERE project_id=?", id)
    db.execute("DELETE FROM lines WHERE project_id=?", id)
    db.execute("DELETE FROM projects WHERE id=?", id)
    return {"ok": True}


class ExportRequest(BaseModel):
    asset_ids: list[str] = Field(min_length=1)
    project_id: str | None = Field(None, description="Export into this project's Unity folder")
    folder: str | None = Field(None, description="Or export into this absolute folder")
    format: Literal["wav", "ogg"] = "wav"
    sample_rate: Literal[22050, 32000, 44100, 48000] | None = None
    channels: Literal[1, 2] | None = None
    version: Literal["latest", "original"] = "latest"
    overwrite: bool = Field(False, description="Only true after the user confirmed replacing the listed files")


@app.post("/api/export", tags=["Projects"])
def export(r: ExportRequest):
    assets = [need("assets", i) for i in r.asset_ids]
    if bool(r.project_id) == bool(r.folder):
        raise ValueError("Choose either a project or a folder")
    if r.project_id:
        p = need("projects", r.project_id)
        if not p["unity_path"]:
            raise ValueError("This project has no Unity folder yet. Set it in Projects.")
        root = unity.check_project(p["unity_path"])

        def root_for(a):
            return root / p["destinations"][unity.slot(a)]
    else:
        folder = Path(r.folder)
        if not folder.is_absolute() or not folder.is_dir():
            raise ValueError("Choose an existing folder with its full path")

        def root_for(a):
            return folder
    items = [(a, source(a, "original" if r.version == "original" else None)["path"]) for a in assets]
    return {"files": unity.export(items, root_for, r.format, r.sample_rate, r.channels, r.overwrite)}


# ---------- voices ----------
class Profile(BaseModel):
    description: str = ""
    gender: str = ""
    age: str = ""
    language: str = "en"
    tone: str = ""
    style: str = ""
    pitch: str = ""
    speed: str = ""
    emotion: str = ""


class VoiceIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    project_id: str | None = None
    profile: Profile = Profile()
    params: dict[str, dict[str, float]] = Field({}, description="Saved generation parameters per model id")


class VoiceFromAsset(VoiceIn):
    asset_id: str = Field(description="A result of /api/generate/voice-design")


class Avatar(BaseModel):
    preset: str = Field("", pattern=r"^[a-z-]{0,20}$", description="Name of a built-in picture. Empty shows the uploaded picture, or initials when there is none.")
    color: str = Field("", pattern=r"^(#[0-9a-fA-F]{6})?$", description="Background colour")


IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp"}


def image_suffix(raw: bytes) -> str:
    """Decide by content, not by file name."""
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if raw.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return ".webp"
    raise ValueError("Use a PNG, JPEG or WebP picture")


def avatar_path(voice) -> Path | None:
    name = (voice["avatar"] or {}).get("image")
    path = config.AVATARS / Path(name).name if name else None
    return path if path and path.exists() else None


def set_avatar(voice, avatar: dict | None) -> dict:
    """Store the new avatar, then remove a picture that is no longer used."""
    old = avatar_path(voice)
    row = db.update("voices", voice["id"], avatar=avatar)
    if old and old.name != (avatar or {}).get("image"):
        old.unlink(missing_ok=True)
    return row


def check_voice_params(params):
    for mid, p in params.items():
        validate(get_model(mid), p)


@app.get("/api/voices", tags=["Voices"])
def list_voices():
    return db.query("SELECT * FROM voices ORDER BY created DESC")


@app.post("/api/voices", tags=["Voices"])
def create_voice(r: VoiceFromAsset):
    a = need("assets", r.asset_id)
    if a["kind"] != "voice-design":
        raise ValueError("Only a designed voice can become a voice profile")
    check_voice_params(r.params)
    vid = db.new_id()
    ref = config.VOICES / f"{vid}.wav"
    shutil.copyfile(a["path"], ref)
    return db.insert("voices", id=vid, name=r.name, project_id=r.project_id, profile=r.profile.model_dump(), reference_path=str(ref),
                     reference_text=a["prompt"], source="designed", model_id=a["model_id"], params=r.params)


@app.post("/api/voices/upload", tags=["Voices"])
async def upload_voice(file: UploadFile = File(), name: str = Form(min_length=1, max_length=100), consent: bool = Form(),
                       reference_text: str = Form(""), project_id: str | None = Form(None), profile: str = Form("{}")):
    if not consent:
        raise ValueError("Confirm that you have the speaker's permission to use this recording")
    raw = await file.read(50_000_001)
    if len(raw) > 50_000_000:
        raise ValueError("The recording must be under 50 MB")
    prof, vid = Profile(**json.loads(profile)), db.new_id()
    tmp, ref = config.VOICES / f"{vid}.upload", config.VOICES / f"{vid}.wav"
    tmp.write_bytes(raw)

    def convert():
        ff = config.ffmpeg()
        if not ff:
            raise ValueError("Reading recordings needs FFmpeg, which was not found")
        r = subprocess.run([ff, "-y", "-loglevel", "error", "-protocol_whitelist", "file,pipe", "-i", str(tmp), "-t", "30", "-vn", "-ac", "1", "-ar", "24000",
                            str(ref)], capture_output=True, creationflags=config.NO_WINDOW)
        if r.returncode or not ref.exists():
            raise ValueError("That file could not be read as audio")
        if audio.info(ref)["duration"] < 3:
            ref.unlink()
            raise ValueError("Use at least 3 seconds of clear speech")
    try:
        await anyio.to_thread.run_sync(convert)
    finally:
        tmp.unlink(missing_ok=True)
    return db.insert("voices", id=vid, name=name, project_id=project_id or None, profile=prof.model_dump(), reference_path=str(ref),
                     reference_text=reference_text.strip(), source="uploaded, permission confirmed", params={})


@app.put("/api/voices/{id}", tags=["Voices"])
def update_voice(id: str, r: VoiceIn):
    need("voices", id)
    check_voice_params(r.params)
    return db.update("voices", id, name=r.name, project_id=r.project_id, profile=r.profile.model_dump(), params=r.params)


@app.post("/api/voices/{id}/duplicate", tags=["Voices"])
def duplicate_voice(id: str):
    v, vid = need("voices", id), db.new_id()
    ref = config.VOICES / f"{vid}.wav"
    shutil.copyfile(v["reference_path"], ref)
    avatar = v["avatar"]
    if old := avatar_path(v):
        new = f"{vid}-{db.new_id()}{old.suffix}"
        shutil.copyfile(old, config.AVATARS / new)
        avatar = avatar | {"image": new}
    return db.insert("voices", **v | {"id": vid, "name": v["name"] + " copy", "reference_path": str(ref), "avatar": avatar, "created": time.time()})


@app.delete("/api/voices/{id}", tags=["Voices"])
def delete_voice(id: str):
    v = need("voices", id)
    if db.one("SELECT id FROM jobs WHERE status IN ('queued','running') AND params LIKE ?", f'%"{id}"%'):
        raise HTTPException(409, "Unfinished jobs use this voice. Cancel them first.")
    Path(v["reference_path"]).unlink(missing_ok=True)
    set_avatar(v, None)
    db.execute("UPDATE lines SET voice_id=NULL WHERE voice_id=?", id)
    db.execute("DELETE FROM voices WHERE id=?", id)
    return {"ok": True}


@app.get("/api/voices/{id}/file", tags=["Voices"])
def voice_file(id: str):
    return FileResponse(need("voices", id)["reference_path"], media_type="audio/wav")


@app.get("/api/voices/{id}/peaks", tags=["Voices"])
def voice_peaks(id: str, n: int = Query(600, ge=10, le=4000)):
    return audio.peaks(need("voices", id)["reference_path"], n)


@app.put("/api/voices/{id}/avatar", tags=["Voices"])
def choose_avatar(id: str, r: Avatar):
    """Set a built-in picture and background colour. An uploaded picture is kept only while no built-in one is chosen."""
    v = need("voices", id)
    image = None if r.preset else (v["avatar"] or {}).get("image")
    return set_avatar(v, r.model_dump() | ({"image": image} if image else {}))


@app.post("/api/voices/{id}/avatar", tags=["Voices"])
async def upload_avatar(id: str, file: UploadFile = File(), color: str = Form("", pattern=r"^(#[0-9a-fA-F]{6})?$")):
    v = need("voices", id)
    raw = await file.read(5_000_001)
    if len(raw) > 5_000_000:
        raise ValueError("The picture must be under 5 MB")
    name = f"{id}-{db.new_id()}{image_suffix(raw)}"
    (config.AVATARS / name).write_bytes(raw)
    return set_avatar(v, {"preset": "", "color": color, "image": name})


@app.delete("/api/voices/{id}/avatar", tags=["Voices"])
def remove_avatar(id: str):
    return set_avatar(need("voices", id), None)


@app.get("/api/voices/{id}/avatar", tags=["Voices"])
def avatar_file(id: str):
    path = avatar_path(need("voices", id))
    if not path:
        raise HTTPException(404, "This voice has no uploaded picture")
    return FileResponse(path, media_type=IMAGE_TYPES[path.suffix], headers={"X-Content-Type-Options": "nosniff"})


# ---------- dialogue ----------
class LineIn(BaseModel):
    dialogue_id: str = Field(min_length=1, max_length=100, pattern=r"^[\w\-]+$")
    character: str = Field(min_length=1, max_length=100)
    text: str = Field(min_length=1, max_length=2000)
    language: str = "en"
    emotion: str = Field("", description="Direction note kept with the line. Current speech models do not act on named emotions.")
    scene: str = ""
    voice_id: str | None = None
    params: dict[str, float] = {}


def line_view(x):
    job = db.one("SELECT id,status,progress,message,error FROM jobs WHERE id=?", x["job_id"]) if x["job_id"] else None
    a = db.one("SELECT * FROM assets WHERE id=?", x["asset_id"]) if x["asset_id"] else None
    return x | {"job": job, "asset": asset_view(a) if a else None}


def add_line(project_id, r: LineIn):
    if db.one("SELECT id FROM lines WHERE project_id=? AND dialogue_id=? COLLATE NOCASE", project_id, r.dialogue_id):
        raise ValueError(f"This project already has a line with the ID {r.dialogue_id}")
    v = r.model_dump()
    if not v["voice_id"]:  # a character keeps one voice
        same = db.one("SELECT voice_id FROM lines WHERE project_id=? AND character=? AND voice_id IS NOT NULL LIMIT 1", project_id, r.character)
        v["voice_id"] = same["voice_id"] if same else None
    pos = db.one("SELECT COALESCE(MAX(position),0)+1 AS n FROM lines WHERE project_id=?", project_id)["n"]
    return db.insert("lines", project_id=project_id, position=pos, **v)


@app.get("/api/projects/{pid}/lines", tags=["Dialogue"])
def list_lines(pid: str):
    need("projects", pid)
    return [line_view(x) for x in db.query("SELECT * FROM lines WHERE project_id=? ORDER BY position", pid)]


@app.post("/api/projects/{pid}/lines", tags=["Dialogue"])
def create_line(pid: str, r: LineIn):
    need("projects", pid)
    return line_view(add_line(pid, r))


@app.put("/api/lines/{id}", tags=["Dialogue"])
def update_line(id: str, r: LineIn):
    x = need("lines", id)
    if db.one("SELECT id FROM lines WHERE project_id=? AND dialogue_id=? COLLATE NOCASE AND id<>?", x["project_id"], r.dialogue_id, id):
        raise ValueError(f"This project already has a line with the ID {r.dialogue_id}")
    return line_view(db.update("lines", id, **r.model_dump()))


@app.post("/api/lines/delete", tags=["Dialogue"])
def delete_lines(r: Ids):
    return {"deleted": sum(db.execute("DELETE FROM lines WHERE id=?", i) for i in r.ids)}


class Assign(BaseModel):
    character: str
    voice_id: str | None


@app.post("/api/projects/{pid}/assign-voice", tags=["Dialogue"])
def assign_voice(pid: str, r: Assign):
    if r.voice_id:
        need("voices", r.voice_id)
    return {"updated": db.execute("UPDATE lines SET voice_id=? WHERE project_id=? AND character=?", r.voice_id, pid, r.character)}


class ImportRequest(BaseModel):
    format: Literal["csv", "json"]
    content: str = Field(max_length=5_000_000)


@app.post("/api/projects/{pid}/lines/import", tags=["Dialogue"])
def import_lines(pid: str, r: ImportRequest):
    """Columns or keys: dialogue_id, character, text, and optionally language, emotion, scene. Bad rows are reported, not guessed."""
    need("projects", pid)
    if r.format == "csv":
        sample = r.content.lstrip("\ufeff")
        delimiter = max(",;\t", key=sample.split("\n", 1)[0].count)
        rows = list(csv.DictReader(io.StringIO(sample), delimiter=delimiter))
    else:
        try:
            rows = json.loads(r.content.lstrip("\ufeff"))
        except ValueError as e:
            raise ValueError(f"This is not valid JSON: {e}")
        rows = rows.get("lines") if isinstance(rows, dict) else rows
        if not isinstance(rows, list):
            raise ValueError('Expected a list of lines, or an object with a "lines" list')
    added, errors = 0, []
    for n, row in enumerate(rows, 1):
        try:
            if not isinstance(row, dict):
                raise ValueError("not an object")
            clean = {re.sub(r"[\s\-]+", "_", str(k).strip().lower()): str(v).strip() for k, v in row.items() if k and v not in (None, "")}
            clean["dialogue_id"] = clean.get("dialogue_id") or clean.get("id", "")
            add_line(pid, LineIn(**{k: v for k, v in clean.items() if k in ("dialogue_id", "character", "text", "language", "emotion", "scene")}))
            added += 1
        except ValueError as e:
            errs = getattr(e, "errors", None)
            errors.append({"row": n, "error": "; ".join(f"{x['loc'][0]}: {x['msg']}" for x in errs()) if errs else str(e)})
    return {"added": added, "errors": errors}


class LinesGenerate(BaseModel):
    line_ids: list[str] = Field(min_length=1, max_length=500)
    model_id: str
    params: dict[str, float] = {}
    seed: int | None = Field(None, ge=0, le=2**31 - 10)


@app.post("/api/dialogue/generate", tags=["Dialogue"])
def generate_lines(r: LinesGenerate):
    """Each line becomes its own job, so one line can be redone or cancelled without touching the others."""
    lines, m, requests = [need("lines", i) for i in r.line_ids], get_model(r.model_id), []
    if "speech" not in m["kinds"]:
        raise ValueError(f"{m['name']} cannot generate dialogue")
    for x in lines:  # check everything first: either the whole batch is queued or none of it
        saved = (db.one("SELECT params FROM voices WHERE id=?", x["voice_id"]) or {"params": {}})["params"].get(m["id"], {}) if x["voice_id"] else {}
        try:
            check_language(m, x["language"])
            check_text(m, x["text"])
            if m["requires_reference"] and not x["voice_id"]:
                raise ValueError(f"{m['name']} needs a voice profile")
            own = {k: v for k, v in x["params"].items() if k in {p["key"] for p in m["params"]}}  # a line may have been tuned for another model
            params = validate(m, saved | r.params | own)
        except ValueError as e:
            raise ValueError(f"{x['dialogue_id']}: {e}")
        requests.append((x, SpeechRequest(model_id=m["id"], project_id=x["project_id"], name=x["dialogue_id"], category="Dialogue", text=x["text"],
                                          tags=[t for t in (x["character"], x["emotion"]) if t], language=x["language"], voice_id=x["voice_id"], seed=r.seed, params=params)))
    jobs = []
    for x, req in requests:
        if x["job_id"]:
            engine.cancel(x["job_id"])
        job = generate_speech(req, line_id=x["id"])
        db.update("lines", x["id"], job_id=job["id"])
        jobs.append(job)
    return jobs


DIST = config.ROOT / "frontend" / "dist"
if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="ui")


def run():
    import uvicorn
    uvicorn.run(app, host=config.HOST, port=config.PORT, log_level="warning")


if __name__ == "__main__":
    run()
