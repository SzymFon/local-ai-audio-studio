from common import emit, progress, save, seed_all, serve

st = {}
LANG = {"zh": "Chinese", "en": "English", "ja": "Japanese", "ko": "Korean", "de": "German", "fr": "French",
        "ru": "Russian", "pt": "Portuguese", "es": "Spanish", "it": "Italian"}


def load(msg):
    import torch
    from qwen_tts import Qwen3TTSModel
    if not torch.cuda.is_available():
        raise RuntimeError("Qwen3-TTS needs a CUDA graphics card; none is available to PyTorch")
    st["model"] = Qwen3TTSModel.from_pretrained(msg["model_dir"], device_map="cuda:0", dtype=torch.bfloat16, attn_implementation="sdpa")
    st["mode"], st["prompts"] = msg["options"]["mode"], {}
    return {"device": "cuda", "vram_bytes": torch.cuda.memory_allocated()}


def generate(m):
    model, sampling = st["model"], dict(temperature=m["params"]["temperature"], top_p=m["params"]["top_p"])
    language = LANG[m["language"]]
    if st["mode"] == "clone":
        key = (m["reference"], m.get("reference_text") or "")
        if key not in st["prompts"]:  # one prompt per voice, reused for every line
            st["prompts"][key] = model.create_voice_clone_prompt(ref_audio=key[0], ref_text=key[1] or None, x_vector_only_mode=not key[1])
    for n, item in enumerate(m["items"]):
        progress((n + 0.1) / len(m["items"]), f"Speaking take {n + 1} of {len(m['items'])}")
        seed_all(item["seed"])
        if st["mode"] == "design":
            wavs, sr = model.generate_voice_design(text=m["text"], instruct=m["instruct"], language=language, **sampling)
        else:
            wavs, sr = model.generate_voice_clone(text=m["text"], language=language, voice_clone_prompt=st["prompts"][key], **sampling)
        level = save(item["path"], wavs[0], sr)
        emit("file", path=item["path"], seed=item["seed"], level_db=level)


serve(load, generate)
