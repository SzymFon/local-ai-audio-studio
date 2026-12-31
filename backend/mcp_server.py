"""MCP server (stdio) for coding agents. It calls the studio's local REST API and starts the studio if it is not running."""
import subprocess
import sys
import time
from pathlib import Path
from typing import Literal

import httpx
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

from studio import config

URL = f"http://{config.HOST}:{config.PORT}/api"
mcp = MCPServer("local-audio-studio", instructions=(
    "Generates game audio on this computer. Typical flow: list_models, generate_*, wait_for_job, then export_to_unity or use the returned file path. "
    "Generation can take minutes; if wait_for_job returns a running job, call it again. Never set overwrite=true unless the user agreed to replace the listed files."))


def _alive() -> bool:
    try:
        return httpx.get(f"{URL}/health", timeout=3).json().get("app") == "local-ai-audio-studio"
    except (httpx.HTTPError, ValueError):
        return False


def _start():
    if _alive():
        return
    log = open(config.LOGS / "server.log", "a", encoding="utf-8")
    flags = config.NO_WINDOW | (subprocess.CREATE_NEW_PROCESS_GROUP if sys.platform == "win32" else 0)
    subprocess.Popen([sys.executable, "-m", "studio.main"], cwd=Path(__file__).parent, stdin=subprocess.DEVNULL, stdout=log, stderr=log, creationflags=flags)
    for _ in range(60):
        time.sleep(0.5)
        if _alive():
            return
    raise ToolError(f"The studio did not start. See {config.LOGS / 'server.log'}")


def _call(method, path, **kw):
    _start()
    r = httpx.request(method, URL + path, timeout=120, **kw)
    if r.is_error:
        try:
            body = r.json()
        except ValueError:
            body = {"detail": r.text[:300]}
        raise ToolError(str(body.get("detail")) + (" Existing files: " + ", ".join(body["conflicts"]) if body.get("conflicts") else ""))
    return r.json()


def _asset(a):
    return {k: a[k] for k in ("id", "name", "kind", "category", "tags", "duration", "sample_rate", "channels", "seed", "prompt", "license", "saved")} | {"path": a["current_path"]}


def _job(j):
    return {k: j[k] for k in ("id", "kind", "status", "progress", "message", "error")} | {"assets": [_asset(a) for a in j.get("assets", [])]}


@mcp.tool()
def list_models() -> list[dict]:
    """List models with install state, what they can generate, limits, supported parameters and licence. Installing is done by the user in Model Manager."""
    keys = ("id", "name", "kinds", "status", "description", "notes", "params", "languages", "min_seconds", "max_seconds", "max_chars", "negative_prompt", "requires_reference")
    return [{k: m[k] for k in keys if m.get(k) is not None} | {"license": m["license"]["name"]} for m in _call("GET", "/models")["models"]]


def _sound(kind, model_id, prompt, duration, name, category, variations, seed, loop, negative_prompt, params, project_id):
    return _job(_call("POST", f"/generate/{kind}", json=dict(
        model_id=model_id, prompt=prompt, duration=duration, name=name, category=category, variations=variations, seed=seed, loop=loop,
        negative_prompt=negative_prompt, params=params or {}, project_id=project_id)))


@mcp.tool()
def generate_sound_effect(prompt: str, duration: float = 3, model_id: str = "moss-sfx", name: str | None = None, category: str = "", variations: int = 1,
                          seed: int | None = None, loop: bool = False, negative_prompt: str = "", params: dict[str, float] | None = None, project_id: str | None = None) -> dict:
    """Queue a sound effect. Categories used by the studio: Combat, Footsteps, Weapons, Magic, Creatures, Environment, Interactions, UI, Items, Foley. The default model needs an NVIDIA card; "sa3-small-sfx" runs on the processor, and there a negative prompt needs params {"cfg_scale": 3}."""
    return _sound("sfx", model_id, prompt, duration, name, category, variations, seed, loop, negative_prompt, params, project_id)


@mcp.tool()
def generate_music(prompt: str, duration: float = 45, model_id: str = "sa3-small-music", name: str | None = None, variations: int = 1, seed: int | None = None,
                   loop: bool = False, negative_prompt: str = "", params: dict[str, float] | None = None, project_id: str | None = None) -> dict:
    """Queue instrumental music. Put genre, mood, instruments and BPM in the prompt. Model "ace-step" makes fuller tracks on the graphics card, 10 to 240 s, without a negative prompt."""
    return _sound("music", model_id, prompt, duration, name, "", variations, seed, loop, negative_prompt, params, project_id)


@mcp.tool()
def generate_ambience(prompt: str, duration: float = 30, model_id: str = "sa3-small-sfx", name: str | None = None, variations: int = 1, seed: int | None = None,
                      loop: bool = True, negative_prompt: str = "", params: dict[str, float] | None = None, project_id: str | None = None) -> dict:
    """Queue an environmental background, a seamless loop by default."""
    return _sound("ambience", model_id, prompt, duration, name, "", variations, seed, loop, negative_prompt, params, project_id)


@mcp.tool()
def design_voice(description: str, preview_text: str, language: str = "en", name: str = "voice", takes: int = 1, model_id: str = "qwen3-voicedesign",
                 seed: int | None = None, project_id: str | None = None) -> dict:
    """Queue voice previews from a written description, in English. For another language such as Polish use model_id "voxcpm2" and a preview text in that language. Then pass a resulting asset id to create_voice_profile."""
    return _job(_call("POST", "/generate/voice-design", json=dict(model_id=model_id, instruct=description, text=preview_text, language=language, name=name,
                                                                variations=takes, seed=seed, project_id=project_id)))


@mcp.tool()
def create_voice_profile(asset_id: str, name: str, description: str = "", language: str = "en", project_id: str | None = None) -> dict:
    """Save a designed preview as a voice. Every line spoken with it uses this same reference."""
    return _call("POST", "/voices", json=dict(asset_id=asset_id, name=name, project_id=project_id, profile={"description": description, "language": language}))


@mcp.tool()
def list_voices() -> list[dict]:
    """List saved voices."""
    return [{k: v[k] for k in ("id", "name", "project_id", "profile", "source")} for v in _call("GET", "/voices")]


@mcp.tool()
def generate_dialogue(text: str, voice_id: str | None = None, language: str = "en", name: str | None = None, model_id: str = "chatterbox-mtl", seed: int | None = None,
                      params: dict[str, float] | None = None, project_id: str | None = None) -> dict:
    """Queue one spoken line. Use the dialogue ID as `name`; it becomes the file name. Model "voxcpm2" suits a voice designed in the same language as the line, such as Polish; it needs a voice_id. With Chatterbox, for a line in another language than the voice's reference, params {"cfg_weight": 0} reduces the accent."""
    return _job(_call("POST", "/generate/speech", json=dict(model_id=model_id, text=text, voice_id=voice_id, language=language, name=name, category="Dialogue", seed=seed,
                                                          params=params or {}, project_id=project_id)))


@mcp.tool()
def get_job(job_id: str) -> dict:
    """Current state of a job, with file paths of finished sounds."""
    return _job(_call("GET", f"/jobs/{job_id}"))


@mcp.tool()
def wait_for_job(job_id: str, seconds: float = 50) -> dict:
    """Wait up to 60 seconds for a job to end. Call again while its status is queued or running."""
    return _job(_call("GET", f"/jobs/{job_id}", params={"wait": max(0, min(60, seconds))}))


@mcp.tool()
def cancel_job(job_id: str) -> dict:
    """Cancel a queued or running job."""
    return _call("POST", f"/jobs/{job_id}/cancel")


@mcp.tool()
def process_audio(asset_id: str, edits: dict, label: str = "Edit", base: str = "original") -> dict:
    """Edit without changing the original; adds a version. Edit keys: trim_start, trim_end, strip_silence, silence_db, reverse, channels (1 or 2), loop_crossfade,
    gain_db, normalize ("peak" or "loudness"), normalize_target, fade_in, fade_out, sample_rate. `base` is "original" or a version id."""
    a = _call("POST", f"/assets/{asset_id}/edit", json=dict(edits=edits, label=label, base=base))
    return _asset(a) | {"version_id": a["versions"][-1]["id"]}


@mcp.tool()
def search_assets(query: str = "", kind: str = "", category: str = "", project_id: str | None = None, include_unsaved: bool = True, limit: int = 50) -> list[dict]:
    """Search sounds by name, prompt, tag or category. Kinds: sfx, music, ambience, speech, voice-design."""
    p = dict(q=query, kind=kind, category=category, saved="all" if include_unsaved else "true", limit=limit) | ({"project_id": project_id} if project_id else {})
    return [_asset(a) for a in _call("GET", "/assets", params=p)]


@mcp.tool()
def save_to_library(asset_ids: list[str], name: str | None = None, tags: list[str] | None = None, project_id: str | None = None) -> list[dict]:
    """Keep sounds in the library, optionally renaming, tagging or assigning them to a project."""
    changes = {k: v for k, v in dict(name=name, tags=tags, project_id=project_id).items() if v is not None}
    return [_asset(a) for a in _call("PATCH", "/assets", json={"ids": asset_ids, "saved": True} | changes)]


@mcp.tool()
def list_projects() -> list[dict]:
    """List studio projects and their Unity folders."""
    return _call("GET", "/projects")


@mcp.tool()
def export_to_unity(asset_ids: list[str], project_id: str, format: Literal["wav", "ogg"] = "wav", sample_rate: int | None = None, channels: int | None = None,
                    overwrite: bool = False) -> dict:
    """Copy sounds into the project's Unity folders. If files exist, nothing is written and the error lists them; ask the user before using overwrite."""
    return _call("POST", "/export", json=dict(asset_ids=asset_ids, project_id=project_id, format=format, sample_rate=sample_rate, channels=channels, overwrite=overwrite))


if __name__ == "__main__":
    mcp.run()
