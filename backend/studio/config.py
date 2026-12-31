import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = Path(os.environ.get("AUDIO_STUDIO_DATA", ROOT / "data"))
MODELS, OUTPUTS, RUNTIMES = DATA / "models", DATA / "outputs", DATA / "runtimes"
VOICES, AVATARS, LOGS = DATA / "voices", DATA / "avatars", DATA / "logs"
WORKERS = ROOT / "workers"
DB_PATH = DATA / "studio.db"
HOST = "127.0.0.1"
PORT = int(os.environ.get("AUDIO_STUDIO_PORT", "8765"))
for _d in (MODELS, OUTPUTS, RUNTIMES, VOICES, AVATARS, LOGS):
    _d.mkdir(parents=True, exist_ok=True)

NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0


def ffmpeg() -> str | None:
    return shutil.which("ffmpeg")


def uv() -> str | None:
    return shutil.which("uv") or next(
        (str(p) for p in [Path.home() / ".local/bin/uv.exe", Path.home() / ".local/bin/uv"] if p.exists()), None)


def runtime_python(name: str) -> Path:
    base = RUNTIMES / name
    return base / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
