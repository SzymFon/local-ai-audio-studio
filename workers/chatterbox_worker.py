from common import emit, progress, save, seed_all, serve

st = {}


def load(msg):
    import torch
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS
    if not torch.cuda.is_available():
        raise RuntimeError("Chatterbox needs a CUDA graphics card; none is available to PyTorch")
    st["model"] = ChatterboxMultilingualTTS.from_local(msg["model_dir"], "cuda", t3_model="v3")
    st["default"] = st["model"].conds
    return {"device": "cuda", "vram_bytes": torch.cuda.memory_allocated()}


def generate(m):
    model, p = st["model"], m["params"]
    if m.get("reference"):
        model.prepare_conditionals(m["reference"], exaggeration=p["exaggeration"])
    else:
        model.conds = st["default"]
    for n, item in enumerate(m["items"]):
        progress((n + 0.1) / len(m["items"]), f"Speaking take {n + 1} of {len(m['items'])}")
        seed_all(item["seed"])
        wav = model.generate(m["text"], language_id=m["language"], exaggeration=p["exaggeration"],
                             cfg_weight=p["cfg_weight"], temperature=p["temperature"])
        level = save(item["path"], wav.squeeze(0).cpu().numpy(), model.sr)
        emit("file", path=item["path"], seed=item["seed"], level_db=level)


serve(load, generate)
