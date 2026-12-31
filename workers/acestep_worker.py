import os
import re
import tempfile

from common import emit, progress, save, seed_all, serve

st = {}


def load(msg):
    os.environ["ACESTEP_CHECKPOINTS_DIR"] = msg["model_dir"]
    import torch
    from acestep.handler import AceStepHandler
    from acestep.llm_inference import LLMHandler
    if not torch.cuda.is_available():
        raise RuntimeError("ACE-Step needs a CUDA graphics card; none is available to PyTorch")
    # The parts take turns in graphics memory, so the model fits next to other programs.
    st["tmp"] = tempfile.TemporaryDirectory(prefix="acestep-", ignore_cleanup_errors=True)  # the package keeps small caches here
    st["dit"], st["lm"] = AceStepHandler(), LLMHandler()
    for text, ok in (
        st["dit"].initialize_service(st["tmp"].name, "acestep-v15-turbo", device="cuda", offload_to_cpu=True),
        st["lm"].initialize(msg["model_dir"], "acestep-5Hz-lm-1.7B", backend="pt", device="cuda", offload_to_cpu=True)):
        if not ok:
            raise RuntimeError(text)
    return {"device": "cuda", "vram_bytes": torch.cuda.memory_allocated()}


def generate(m):
    from acestep.inference import GenerationConfig, GenerationParams, generate_music
    p, total = m["params"], len(m["items"])
    tempo = re.search(r"\b(\d{2,3})\s*bpm\b", m["prompt"], re.I)
    bpm = int(tempo[1]) if tempo and 30 <= int(tempo[1]) <= 300 else None  # None: the model chooses
    for n, item in enumerate(m["items"]):
        label = f"Composing take {n + 1} of {total}"
        progress((n + 0.05) / total, label)
        seed_all(item["seed"])
        r = generate_music(
            st["dit"], st["lm"],
            GenerationParams(caption=m["prompt"], lyrics="[Instrumental]", instrumental=True, duration=m["duration"], inference_steps=int(p["steps"]),
                             bpm=bpm, seed=item["seed"], thinking=True),
            GenerationConfig(batch_size=1, use_random_seed=False, seeds=[item["seed"]], audio_format="wav"),
            progress=lambda f, desc="", **_: progress((n + 0.05 + 0.9 * min(1, f or 0)) / total, label))
        if not r.success:
            raise RuntimeError(r.error or r.status_message)
        audio = r.audios[0]
        level = save(item["path"], audio["tensor"].float().cpu().numpy().T, audio["sample_rate"])
        emit("file", path=item["path"], seed=item["seed"], level_db=level)


serve(load, generate)
