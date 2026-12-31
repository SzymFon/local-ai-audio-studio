"""Stable Audio 3 through Stability AI's official LiteRT runtime (vendored in vendor/sa3_tflite, MIT)."""
import sys
from pathlib import Path

from common import emit, progress, save, serve

VENDOR = Path(__file__).parent / "vendor" / "sa3_tflite"
sys.path[:0] = [str(VENDOR), str(VENDOR / "scripts")]
import numpy as np  # noqa: E402
import sa3_tflite as S  # noqa: E402
from sa3_tflite import P, RungDecoder, make_dit_backend  # noqa: E402

DIT = {"sm-sfx": "sa3-sm-sfx/dit_fp32", "sm-music": "sa3-sm-music/dit_fp32", "medium": "sa3-m/dit_w8a8"}
st = {}


def load(msg):
    base = Path(msg["model_dir"]) / "tflite"
    st.update(threads=msg["threads"], dit=base / f"{DIT[msg['options']['dit']]}.tflite", tok=P.Tokenizer(),
              t5=P.T5GemmaTFLite(base / "t5gemma/encoder_fp16.tflite", msg["threads"]),
              dec=RungDecoder(base / "same-s/dec_fp32.tflite", threads=msg["threads"], trim=S.RUNG_TRIM["same-s"], max_rung=None))
    return {"device": "cpu"}


def generate(m):
    secs, steps, cfg = m["duration"], int(m["params"]["steps"]), float(m["params"]["cfg_scale"])
    length = S.valid_T_lat(secs)
    ids, mask = st["tok"](m["prompt"])
    hidden, null_h, null_m = st["t5"](ids, mask), None, None
    if cfg != 1.0:
        if m.get("negative_prompt"):
            n_ids, n_mask = st["tok"](m["negative_prompt"])
            null_h, null_m = st["t5"](n_ids, n_mask), n_mask.astype(np.float32)
        else:
            null_h = np.zeros((1, S.COND_TOKENS, S.COND_DIM), np.float32)
            null_m = np.zeros((1, S.COND_TOKENS), np.float32)
    dit = make_dit_backend(st["dit"], length, hidden, mask.astype(np.float32), secs, st["threads"], cfg=cfg, apg=1.0,
                           null_hidden=null_h, null_mask=null_m, local_add_cond=None, batched=False)
    total = len(m["items"])
    for n, item in enumerate(m["items"]):
        x0, noise = P.make_noise(length, steps, item["seed"])
        latents = P.sample(dit, x0, noise, P.build_pingpong_schedule(steps, 1.0), None, None, paste_back=None,
                           on_step=lambda i, t: progress((n + 0.9 * i / t) / total, f"Variation {n + 1} of {total}, step {i}/{t}"))
        if length % 2:  # this decoder needs an even length
            latents = np.concatenate([latents, latents[:, :, -1:]], axis=2)
        audio = st["dec"].decode(latents)[0][:, : int(round(secs * S.SAMPLE_RATE))]
        level = save(item["path"], audio.T, S.SAMPLE_RATE)
        emit("file", path=item["path"], seed=item["seed"], level_db=level)


serve(load, generate)
