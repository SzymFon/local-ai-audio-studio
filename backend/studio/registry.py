"""Every model the studio knows about.

To add a model: describe it here, add `workers/<worker>.py` that speaks the JSON-lines protocol in
`workers/common.py`, and list its Python packages in `workers/runtimes/<runtime>.txt`.
Only parameters listed in `params` reach the UI, the API and the worker.
"""

STABILITY = {
    "name": "Stability AI Community License", "url": "https://stability.ai/license", "commercial": "conditional",
    "summary": "Free for commercial use while you or your organisation earn under US$1M a year. Commercial use requires "
               "registration at stability.ai/community-license; above that revenue you need an enterprise licence. You own the outputs.",
}
MIT = {"name": "MIT", "url": "https://huggingface.co/ResembleAI/chatterbox", "commercial": "yes",
       "summary": "Commercial use allowed. Generated speech carries an inaudible Perth watermark added by the model's own code."}
APACHE = {"name": "Apache 2.0", "url": "https://www.apache.org/licenses/LICENSE-2.0", "commercial": "yes",
          "summary": "Commercial use allowed."}
MIT_ACE = {"name": "MIT", "url": "https://huggingface.co/ACE-Music/Ace-Step1.5", "commercial": "yes",
           "summary": "Commercial use allowed. The authors ask you to check that a result is not too close to existing music before you publish it."}


def num(key, label, default, lo, hi, step, help=""):
    return dict(key=key, label=label, type="number", default=default, min=lo, max=hi, step=step, help=help)


SA3_PARAMS = [
    num("steps", "Steps", 8, 1, 50, 1, "These checkpoints are distilled for 8 steps."),
    num("cfg_scale", "Prompt guidance", 1.0, 1.0, 8.0, 0.5, "1 is the model's native setting. A negative prompt needs a value above 1, which doubles generation time."),
]
SA3_REPO = ("stabilityai/stable-audio-3-optimized", "30cb2644da54bfa63275d1bc7f1fa67fc718680f")
SA3_SHARED = ["tflite/t5gemma/encoder_fp16.tflite", "tflite/same-s/dec_fp32.tflite", "LICENSE.md"]


def sa3(id, name, dit, files, max_seconds, kinds, desc, ram):
    return dict(
        id=id, name=name, developer="Stability AI", kinds=kinds, description=desc, repo=SA3_REPO[0], revision=SA3_REPO[1],
        store="stable-audio-3", files=[*files, *SA3_SHARED], license=STABILITY, runtime="sa3-tflite", worker="stable_audio_tflite.py",
        device="cpu", vram_gb=0, ram_gb=ram, max_seconds=max_seconds, min_seconds=0.5, sample_rate=44100, params=SA3_PARAMS,
        negative_prompt=True, options={"dit": dit}, languages=None,
        notes="Runs on the processor through Stability AI's official LiteRT runtime, so it uses no graphics memory.")


TTS_SAMPLING = num("temperature", "Variation", 0.8, 0.1, 1.5, 0.05, "Lower is steadier, higher is more varied.")
QWEN_LANGS = {"zh": "Chinese", "en": "English", "ja": "Japanese", "ko": "Korean", "de": "German", "fr": "French",
              "ru": "Russian", "pt": "Portuguese", "es": "Spanish", "it": "Italian"}
CHATTERBOX_LANGS = {
    "ar": "Arabic", "da": "Danish", "de": "German", "el": "Greek", "en": "English", "es": "Spanish", "fi": "Finnish", "fr": "French",
    "he": "Hebrew", "hi": "Hindi", "it": "Italian", "ja": "Japanese", "ko": "Korean", "ms": "Malay", "nl": "Dutch", "no": "Norwegian",
    "pl": "Polish", "pt": "Portuguese", "ru": "Russian", "sv": "Swedish", "sw": "Swahili", "tr": "Turkish", "zh": "Chinese"}
VOX_LANGS = dict(sorted((CHATTERBOX_LANGS | {
    "my": "Burmese", "id": "Indonesian", "km": "Khmer", "lo": "Lao", "tl": "Tagalog", "th": "Thai", "vi": "Vietnamese"}).items(), key=lambda x: x[1]))
_TOKENIZER = ["added_tokens.json", "chat_template.jinja", "config.json", "merges.txt", "model.safetensors", "special_tokens_map.json",
              "tokenizer.json", "tokenizer_config.json", "vocab.json"]
# The two .py files next to the weights are left out on purpose: the pinned package brings its own newer ones.
ACE_FILES = ["config.json", "acestep-v15-turbo/config.json", "acestep-v15-turbo/model.safetensors", "acestep-v15-turbo/silence_latent.pt",
             "vae/config.json", "vae/diffusion_pytorch_model.safetensors",
             *(f"{d}/{f}" for d in ("Qwen3-Embedding-0.6B", "acestep-5Hz-lm-1.7B") for f in _TOKENIZER)]
MOSS_SFX_FILES = [
    "model_index.json", "scheduler/scheduler_config.json", "transformer/config.json", "transformer/diffusion_pytorch_model.safetensors",
    "vae/vae_128d_48k.pth", "text_encoder/config.json", "text_encoder/generation_config.json", "text_encoder/model-00001-of-00002.safetensors",
    "text_encoder/model-00002-of-00002.safetensors", "text_encoder/model.safetensors.index.json", "tokenizer/merges.txt",
    "tokenizer/tokenizer.json", "tokenizer/tokenizer_config.json", "tokenizer/vocab.json"]
QWEN_FILES = ["config.json", "generation_config.json", "merges.txt", "model.safetensors", "preprocessor_config.json",
              "speech_tokenizer/config.json", "speech_tokenizer/configuration.json", "speech_tokenizer/model.safetensors",
              "speech_tokenizer/preprocessor_config.json", "tokenizer_config.json", "vocab.json"]


def qwen(id, name, repo, revision, mode, desc, vram, **kw):
    return dict(id=id, name=name, developer="Alibaba Qwen", description=desc, repo=repo, revision=revision, store=id, files=QWEN_FILES,
                license=APACHE, runtime="qwen-tts", worker="qwen_worker.py", device="cuda", vram_gb=vram, ram_gb=6, sample_rate=24000,
                negative_prompt=False, options={"mode": mode}, languages=QWEN_LANGS, max_chars=600,
                params=[num("temperature", "Variation", 0.9, 0.1, 1.5, 0.05), num("top_p", "Top-p", 1.0, 0.1, 1.0, 0.05)],
                notes="Does not support Polish.", **kw)


MODELS = [
    # First, so it is the default for sound effects.
    dict(id="moss-sfx", name="MOSS-SoundEffect v2.0", developer="OpenMOSS", kinds=["sfx"],
         description="Sound effects up to 30 s, mono 48 kHz. Follows the description more closely than Stable Audio in our small test.",
         repo="OpenMOSS-Team/MOSS-SoundEffect-v2.0", revision="517659da401f2702565ddafda9379efc7ccfc6ab", store="moss-sfx", files=MOSS_SFX_FILES,
         license=APACHE, runtime="moss-sfx", python="3.12", worker="moss_sfx_worker.py", device="cuda", vram_gb=8, ram_gb=10, min_seconds=0.5,
         max_seconds=30, sample_rate=48000, negative_prompt=True, options={}, languages=None,
         params=[num("steps", "Steps", 50, 20, 100, 5, "The authors use 100. In our test 50 matched the description just as well in half the time."),
                 num("cfg_scale", "Prompt guidance", 4.0, 1.0, 8.0, 0.5, "Higher follows the description more closely.")],
         notes="Runs on the graphics card, about 15 seconds per sound. Reads English and Chinese. Name one event and how it sounds."),
    sa3("sa3-small-sfx", "Stable Audio 3 Small SFX", "sm-sfx", ["tflite/sa3-sm-sfx/dit_fp32.tflite"], 120, ["sfx", "ambience"],
        "Sound effects and environmental audio, stereo 44.1 kHz.", 4),
    sa3("sa3-small-music", "Stable Audio 3 Small Music", "sm-music", ["tflite/sa3-sm-music/dit_fp32.tflite"], 120, ["music"],
        "Instrumental music, stereo 44.1 kHz.", 4),
    sa3("sa3-medium", "Stable Audio 3 Medium", "medium", ["tflite/sa3-m/dit_w8a8.tflite"], 380, ["music", "sfx", "ambience"],
        "Larger model for longer, richer music. 8-bit build.", 6),
    dict(id="ace-step", name="ACE-Step 1.5", developer="ACE-Step", kinds=["music"],
         description="Full instrumental tracks with a planned structure, stereo 48 kHz.", repo="ACE-Music/Ace-Step1.5",
         revision="19671f406d603126926c1b7e2adc169acbcade22", store="ace-step", files=ACE_FILES, license=MIT_ACE, runtime="acestep",
         worker="acestep_worker.py", device="cuda", vram_gb=9, ram_gb=12, min_seconds=10, max_seconds=240, sample_rate=48000,
         negative_prompt=False, loop_tail=8, options={}, languages=None, params=[num("steps", "Steps", 8, 4, 20, 1, "This checkpoint is distilled for 8 steps.")],
         notes="Runs on the graphics card. A tempo such as 90 BPM in the description is passed on as an exact setting."),
    dict(id="chatterbox-mtl", name="Chatterbox Multilingual v3", developer="Resemble AI", kinds=["speech"],
         description="Dialogue in 23 languages, including Polish and English, from a reference voice.", repo="ResembleAI/chatterbox",
         revision="5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18", store="chatterbox-mtl",
         files=["ve.pt", "t3_mtl23ls_v3.safetensors", "s3gen.pt", "grapheme_mtl_merged_expanded_v1.json", "conds.pt", "Cangjie5_TC.json"],
         license=MIT, runtime="chatterbox", worker="chatterbox_worker.py", device="cuda", vram_gb=5, ram_gb=5, sample_rate=24000,
         negative_prompt=False, languages=CHATTERBOX_LANGS, max_chars=300, requires_reference=False, emotion="intensity", options={},
         params=[num("exaggeration", "Emotional intensity", 0.5, 0.0, 1.5, 0.05, "0.5 is neutral. This model has intensity, not named emotions."),
                 num("cfg_weight", "Reference adherence", 0.5, 0.0, 1.0, 0.05, "Set to 0 when the voice's reference is in another language, to reduce accent carry-over."),
                 TTS_SAMPLING],
         notes="Has a built-in default voice, used when no voice profile is chosen."),
    dict(id="voxcpm2", name="VoxCPM2", developer="OpenBMB", kinds=["voice-design", "speech"],
         description="Creates voices from a description and speaks dialogue, in 30 languages with Polish, 48 kHz.", repo="openbmb/VoxCPM2",
         revision="7936080b41163874f38610f46f438e2c0757f9fd", store="voxcpm2",
         files=["audiovae.pth", "config.json", "model.safetensors", "special_tokens_map.json", "tokenization_voxcpm2.py", "tokenizer.json", "tokenizer_config.json"],
         license=APACHE, runtime="voxcpm", worker="voxcpm_worker.py", device="cuda", vram_gb=7, ram_gb=6, sample_rate=48000,
         # With a transcript in another language the voice keeps that language's accent and misses words, so it is sent only when both match.
         negative_prompt=False, options={"transcript": "same-language"}, languages=VOX_LANGS, max_chars=600, requires_reference=True, emotion="description",
         params=[num("cfg_value", "Guidance", 2.0, 1.0, 3.0, 0.1, "Higher follows the description or the reference voice more closely."),
                 num("steps", "Steps", 10, 4, 30, 1, "More steps can sound cleaner and take longer.")],
         notes="For clean Polish, design the voice in Polish too. Write words in lower case: it spells out words in capitals."),
    qwen("qwen3-voicedesign", "Qwen3-TTS VoiceDesign 1.7B", "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", "5ecdb67327fd37bb2e042aab12ff7391903235d3",
         "design", "Creates a new voice from a written description.", 6, kinds=["voice-design"], emotion="description"),
    qwen("qwen3-base", "Qwen3-TTS Base 1.7B", "Qwen/Qwen3-TTS-12Hz-1.7B-Base", "fd4b254389122332181a7c3db7f27e918eec64e3",
         "clone", "Keeps a designed or authorised voice consistent across lines.", 6, kinds=["speech"], requires_reference=True, emotion=None),
]
BY_ID = {m["id"]: m for m in MODELS}

# Known, but no working adapter yet. Shown so nobody mistakes them for installed or silently substituted models.
NOT_INTEGRATED = [
    dict(id="stable-audio-open-small", name="Stable Audio Open Small", developer="Stability AI", license=STABILITY, size=1.7e9,
         url="https://huggingface.co/stabilityai/stable-audio-open-small",
         reason="The download requires a Hugging Face account that has accepted Stability AI's terms. No adapter is included yet."),
    dict(id="moss-tts", name="MOSS-TTS Local Transformer v1.5", developer="OpenMOSS", license=APACHE, size=9.1e9,
         url="https://huggingface.co/OpenMOSS-Team/MOSS-TTS-Local-Transformer-v1.5",
         reason="Optional alternative for dialogue. No adapter is included yet."),
]


def validate(model: dict, params: dict) -> dict:
    """Return clean parameters, or raise ValueError. Nothing unsupported is dropped silently."""
    specs = {p["key"]: p for p in model["params"]}
    unknown = set(params) - set(specs)
    if unknown:
        raise ValueError(f"{model['name']} does not support: {', '.join(sorted(unknown))}")
    out = {}
    for key, spec in specs.items():
        value = params.get(key, spec["default"])
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not spec["min"] <= value <= spec["max"]:
            raise ValueError(f"{spec['label']} must be between {spec['min']} and {spec['max']}")
        out[key] = value
    return out
