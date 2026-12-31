"""Audio processing. Every edit reads the original and writes a new file."""
import subprocess
from pathlib import Path

import numpy as np
import pyloudnorm
import soundfile as sf
import soxr

from . import config


def read(path) -> tuple[np.ndarray, int]:
    return sf.read(str(path), dtype="float32", always_2d=True)


def write(path, data, sr):
    path = Path(path)
    data = np.clip(data, -1, 1)
    if path.suffix == ".ogg":
        ff = config.ffmpeg()
        if not ff:
            raise ValueError("OGG export needs FFmpeg, which was not found on this computer")
        r = subprocess.run([ff, "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(sr), "-ac", str(data.shape[1]), "-i", "-",
                            "-c:a", "libvorbis", "-q:a", "6", str(path)],
                           input=data.astype("<f4").tobytes(), capture_output=True, creationflags=config.NO_WINDOW)
        if r.returncode:
            raise ValueError("FFmpeg failed: " + r.stderr.decode(errors="replace")[-300:])
    else:
        sf.write(str(path), data, sr, subtype="PCM_16")


def info(path) -> dict:
    i = sf.info(str(path))
    return {"duration": i.frames / i.samplerate, "sample_rate": i.samplerate, "channels": i.channels}


def peaks(path, n=600) -> list[float]:
    data = np.abs(read(path)[0]).max(axis=1)
    edges = np.linspace(0, len(data), min(n, len(data)) + 1).astype(int)
    return [round(float(v), 4) for v in np.maximum.reduceat(data, edges[:-1])]


def resample(data, sr, target):
    return data if sr == target else soxr.resample(data, sr, target).astype("float32")


def make_loop(data, sr, crossfade):
    """Fold the tail over the head with equal power, so the end runs into the start without a click."""
    n = int(crossfade * sr)
    if n < 1 or n * 2 >= len(data):
        raise ValueError("The loop crossfade must be shorter than half of the sound")
    t = np.linspace(0, np.pi / 2, n, dtype="float32")[:, None]
    out = data[:-n].copy()
    out[:n] = data[:n] * np.sin(t) + data[-n:] * np.cos(t)
    return out / max(1.0, float(np.abs(out).max()))


def process(data, sr, e: dict) -> tuple[np.ndarray, int]:
    total = len(data) / sr
    start, end = e.get("trim_start") or 0, e.get("trim_end") or total
    if not 0 <= start < end <= total + 0.01:
        raise ValueError(f"The trim range must lie within 0 and {total:.2f} seconds")
    data = data[int(start * sr): int(end * sr)].copy()
    if e.get("strip_silence"):
        loud = np.flatnonzero(np.abs(data).max(axis=1) > 10 ** (e.get("silence_db", -50) / 20))
        if len(loud):
            pad = int(0.005 * sr)
            data = data[max(0, loud[0] - pad): loud[-1] + pad]
    if e.get("reverse"):
        data = data[::-1].copy()
    if e.get("channels") == 1 and data.shape[1] > 1:
        data = data.mean(axis=1, keepdims=True)
    elif e.get("channels") == 2 and data.shape[1] == 1:
        data = np.repeat(data, 2, axis=1)
    if e.get("loop_crossfade"):
        data = make_loop(data, sr, e["loop_crossfade"])
    data = data * 10 ** ((e.get("gain_db") or 0) / 20)
    if e.get("normalize") == "peak":
        data = data * (10 ** (e.get("normalize_target", -1) / 20) / max(float(np.abs(data).max()), 1e-9))
    elif e.get("normalize") == "loudness":
        if len(data) < sr * 0.4:
            raise ValueError("Loudness normalisation needs at least 0.4 seconds. Use peak normalisation instead.")
        now = pyloudnorm.Meter(sr).integrated_loudness(data)
        if np.isfinite(now):
            data = data * 10 ** ((e.get("normalize_target", -16) - now) / 20)
            data = data * min(1.0, 0.89 / max(float(np.abs(data).max()), 1e-9))
    for key, flip in (("fade_in", False), ("fade_out", True)):
        n = min(int((e.get(key) or 0) * sr), len(data))
        if n:
            ramp = np.linspace(0, 1, n, dtype="float32")[:, None]
            if flip:
                data[-n:] *= ramp[::-1]
            else:
                data[:n] *= ramp
    if e.get("sample_rate"):
        data, sr = resample(data, sr, e["sample_rate"]), e["sample_rate"]
    return data.astype("float32"), sr


def crossfade(a, b, sr, seconds):
    n = int(seconds * sr)
    if n >= min(len(a), len(b)):
        raise ValueError("The crossfade must be shorter than both sounds")
    if n < 1:
        return np.concatenate([a, b])
    t = np.linspace(0, np.pi / 2, n, dtype="float32")[:, None]
    return np.concatenate([a[:-n], a[-n:] * np.cos(t) + b[:n] * np.sin(t), b[n:]])


def mix(layers, duration, sr=44100, loop_crossfade=0.0):
    """layers: [(data, sr, gain_db, offset_seconds, loop)]. Looping layers repeat to fill the whole length."""
    extra = loop_crossfade if loop_crossfade else 0
    n = int((duration + extra) * sr)
    out = np.zeros((n, 2), dtype="float32")
    for data, layer_sr, gain, offset, loop in layers:
        data = resample(data, layer_sr, sr)
        data = np.repeat(data, 2, axis=1) if data.shape[1] == 1 else data[:, :2]
        at = int(offset * sr)
        if at >= n:
            continue
        if loop:
            data = np.tile(data, (int(np.ceil((n - at) / len(data))), 1))
        data = data[: n - at]
        out[at: at + len(data)] += data * 10 ** (gain / 20)
    peak = float(np.abs(out).max())
    if peak > 0.98:
        out *= 0.98 / peak
    return make_loop(out, sr, loop_crossfade) if loop_crossfade else out
