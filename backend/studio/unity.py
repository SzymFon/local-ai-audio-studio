import re
import shutil
from pathlib import Path

from . import audio

DEFAULT_DESTINATIONS = {"sfx": "Assets/Audio/SFX", "voices": "Assets/Audio/Voices", "music": "Assets/Audio/Music",
                        "ambience": "Assets/Audio/Ambience", "ui": "Assets/Audio/UI"}


class Conflict(Exception):
    def __init__(self, files):
        self.files = files


def safe_name(name: str) -> str:
    name = re.sub(r"[^\w\-]+", "_", name, flags=re.UNICODE).strip("_")[:100] or "sound"
    return f"_{name}" if re.fullmatch(r"(?i)con|prn|aux|nul|com\d|lpt\d", name) else name


def check_project(path: str) -> Path:
    p = Path(path)
    if not p.is_absolute() or not (p / "Assets").is_dir() or not (p / "ProjectSettings").is_dir():
        raise ValueError("That is not a Unity project folder. Choose the folder that contains Assets and ProjectSettings.")
    return p.resolve()


def check_destinations(d: dict) -> dict:
    if set(d) - set(DEFAULT_DESTINATIONS):
        raise ValueError("Unknown destination: " + ", ".join(set(d) - set(DEFAULT_DESTINATIONS)))
    for v in d.values():
        parts = Path(v).parts
        if Path(v).is_absolute() or Path(v).drive or not parts or parts[0] != "Assets" or ".." in parts:
            raise ValueError("Destinations must be folders inside Assets")
    return DEFAULT_DESTINATIONS | d


def slot(asset: dict) -> str:
    if asset["kind"] == "sfx":
        return "ui" if asset["category"] == "UI" else "sfx"
    return {"music": "music", "ambience": "ambience"}.get(asset["kind"], "voices")


def export(items, root_for, fmt, sample_rate, channels, overwrite) -> list[str]:
    """items: [(asset, source_path)]; root_for(asset) gives the folder. Nothing is written if any file is in the way."""
    plan = [(src, root_for(a) / f"{safe_name(a['name'])}.{fmt}") for a, src in items]
    targets = [str(t).lower() for _, t in plan]
    if twice := sorted({t.name for _, t in plan if targets.count(str(t).lower()) > 1}):
        raise ValueError("Several selected sounds would get the same file name: " + ", ".join(twice))
    if not overwrite and (existing := [str(t) for _, t in plan if t.exists()]):
        raise Conflict(existing)
    for src, target in plan:
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(f".{target.stem}.partial.{fmt}")
        try:
            if fmt == "wav" and not sample_rate and not channels:
                shutil.copyfile(src, tmp)
            else:
                data, sr = audio.process(*audio.read(src), {"sample_rate": sample_rate, "channels": channels})
                audio.write(tmp, data, sr)
            tmp.replace(target)
        finally:
            tmp.unlink(missing_ok=True)
    return [str(t) for _, t in plan]
