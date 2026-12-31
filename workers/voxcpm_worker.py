import re

from common import emit, progress, save, seed_all, serve

st = {}


def load(msg):
    import torch
    from voxcpm import VoxCPM
    if not torch.cuda.is_available():
        raise RuntimeError("VoxCPM2 needs a CUDA graphics card; none is available to PyTorch")
    st["model"] = VoxCPM(msg["model_dir"], zipenhancer_model_path=None, enable_denoiser=False, optimize=False, device="cuda")
    return {"device": "cuda", "vram_bytes": torch.cuda.memory_allocated()}


def generate(m):
    model, p = st["model"], m["params"]
    text = " ".join(m["text"].split())
    text = re.sub(r"\s+([,.;:!?…])", r"\1", text)  # a space before punctuation makes the model add words
    voice = {}
    if m.get("reference"):
        voice["reference_wav_path"] = m["reference"]
        if m.get("reference_text"):
            voice |= {"prompt_wav_path": m["reference"], "prompt_text": m["reference_text"]}
    elif m.get("instruct"):  # the model reads a description in parentheses in front of the text
        text = f"({re.sub(r'[()]', ' ', m['instruct']).strip()}){text}"
    for n, item in enumerate(m["items"]):
        progress((n + 0.1) / len(m["items"]), f"Speaking take {n + 1} of {len(m['items'])}")
        seed_all(item["seed"])
        wav = model.generate(text=text, cfg_value=p["cfg_value"], inference_timesteps=int(p["steps"]), **voice)
        level = save(item["path"], wav, model.tts_model.sample_rate)
        emit("file", path=item["path"], seed=item["seed"], level_db=level)


serve(load, generate)
