"""JSON-lines protocol between the backend and one isolated model process.

stdin:  {"cmd":"load", "model_dir":..., "options":{...}, "threads":8} | {"cmd":"generate", ...job}
stdout: {"event":"ready"|"loaded"|"progress"|"file"|"done"|"error", ...}
Anything a library prints goes to stderr, which the backend writes to a log file.
"""
import json
import os
import sys
import traceback

_out = os.fdopen(os.dup(1), "w", encoding="utf-8", buffering=1)
os.dup2(2, 1)
sys.stdout = sys.stderr


def emit(event, **data):
    _out.write(json.dumps({"event": event, **data}) + "\n")
    _out.flush()


def progress(fraction, message=""):
    emit("progress", fraction=float(fraction), message=message)


def save(path, audio, sample_rate):
    """audio: float array, (samples,) or (samples, channels). Returns the level change in dB.

    The level is left alone unless the result would clip, or is so quiet (peak under -20 dBFS) that 16 bits would lose detail.
    """
    import numpy as np
    import soundfile as sf
    audio = np.asarray(audio, dtype=np.float32)
    if audio.size == 0 or not np.isfinite(audio).all():
        raise RuntimeError("The model returned empty or invalid audio")
    peak = float(np.abs(audio).max())
    if peak < 1e-4:
        raise RuntimeError("The model returned silence")
    gain = 0.25 / peak if peak < 0.1 else 0.999 / peak if peak > 1 else 1.0
    sf.write(path, audio * gain, sample_rate, subtype="PCM_16")
    return round(20 * float(np.log10(gain)), 1)


def seed_all(seed):
    import random
    import numpy as np
    import torch
    random.seed(seed)
    np.random.seed(seed % 2**32)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)


def serve(load, generate):
    emit("ready")
    for line in sys.stdin:
        try:
            msg = json.loads(line)
            if msg["cmd"] == "load":
                emit("loaded", **(load(msg) or {}))
            elif msg["cmd"] == "generate":
                generate(msg)
                emit("done")
        except Exception as e:
            traceback.print_exc()
            emit("error", message=f"{type(e).__name__}: {e}")
