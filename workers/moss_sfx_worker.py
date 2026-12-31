"""MOSS-SoundEffect v2.0 through OpenMOSS's own pipeline, with less graphics memory: see `load`."""
import math
import os

os.environ["TORCHDYNAMO_DISABLE"] = "1"  # compiling takes minutes and needs a compiler that Windows PCs rarely have
from common import emit, progress, save, serve  # noqa: E402

LATENTS_PER_SECOND = 50
st = {}


def load(msg):
    import torch
    from moss_soundeffect_v2.pipeline_moss_soundeffect import MossSoundEffectPipeline
    if not torch.cuda.is_available():
        raise RuntimeError("MOSS-SoundEffect needs a CUDA graphics card; none is available to PyTorch")
    pipe = MossSoundEffectPipeline.from_pretrained(msg["model_dir"], torch_dtype=torch.bfloat16, device="cpu")
    e = pipe.engine
    e.device = "cuda"
    for q in e.dit.parameters(): q.data = q.data.to(torch.bfloat16)
    e.dit.to("cuda")
    e.vae.to("cuda")

    # The text reader is on the graphics card only while it reads, and each text is read once.
    encode, texts = e.prompter.encode_prompt, {}

    def encode_once(prompt, **kw):
        if prompt not in texts:
            e.text_encoder.to("cuda")
            texts[prompt] = encode(prompt, **kw)
        return texts[prompt]

    def place(names=()):
        if "dit" in names:
            e.text_encoder.to("cpu")
            torch.cuda.empty_cache()
            texts.clear() if len(texts) > 50 else None

    # The model always plans 30 seconds; only the part that is kept gets turned into sound.
    decode = e.vae.decode
    e.vae.decode = lambda z: decode(z[:, :, : st["latents"]])
    e.prompter.encode_prompt, e.load_models_to_device = encode_once, place
    st["pipe"] = pipe
    return {"device": "cuda", "vram_bytes": torch.cuda.memory_allocated()}


def generate(m):
    p, total = m["params"], len(m["items"])
    seconds = math.ceil(m["duration"] * 10) / 10
    st["latents"] = math.ceil(seconds * LATENTS_PER_SECOND) + 25
    for n, item in enumerate(m["items"]):
        def steps(timesteps):
            for i, t in enumerate(timesteps):
                progress((n + 0.95 * i / len(timesteps)) / total, f"Variation {n + 1} of {total}, step {i + 1}/{len(timesteps)}")
                yield t
        audio = st["pipe"](prompt=m["prompt"], negative_prompt=m.get("negative_prompt") or "", seconds=seconds, seed=item["seed"],
                           num_inference_steps=int(p["steps"]), cfg_scale=float(p["cfg_scale"]), progress_bar_cmd=steps)
        audio = audio[0, 0, : round(m["duration"] * 48000)].float().cpu().numpy()
        level = save(item["path"], audio, 48000)
        emit("file", path=item["path"], seed=item["seed"], level_db=level)


serve(load, generate)
