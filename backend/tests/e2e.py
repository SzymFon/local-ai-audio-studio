"""End-to-end check with the real models. Needs a running studio and the installed models; takes a few minutes.

    .venv/Scripts/python.exe tests/e2e.py                 every installed model
    .venv/Scripts/python.exe tests/e2e.py sa3-small-sfx   only the named models

It creates a temporary project and a throwaway Unity folder, and removes everything it made at the end.
"""
import json
import os
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
import soundfile as sf

API = f"http://127.0.0.1:{os.environ.get('AUDIO_STUDIO_PORT', '8765')}/api"
made, failures = [], []


def call(path, body=None, method=None):
    data = None if body is None else json.dumps(body).encode()
    r = urllib.request.Request(API + path, data, {"content-type": "application/json"}, method=method)
    try:
        return 200, json.load(urllib.request.urlopen(r))
    except urllib.error.HTTPError as e:
        return e.code, json.load(e)


def ok(path, body=None, method=None):
    code, d = call(path, body, method)
    assert code == 200, (path, code, d)
    return d


def finish(job):
    while job["status"] in ("queued", "running"):
        job = ok(f"/jobs/{job['id']}?wait=30")
    made.extend(a["id"] for a in job["assets"])
    assert job["status"] == "done", (job["kind"], job["status"], job["error"])
    return job


def check_audio(path, seconds=None):
    d, sr = sf.read(path, always_2d=True)
    peak, length = np.abs(d).max(), len(d) / sr
    assert peak > 0.02, f"{path} is close to silent"
    assert d.std() > 1e-4
    if seconds:
        assert abs(length - seconds) < 0.05, (length, seconds)
    return f"{length:.2f} s, {sr} Hz, {d.shape[1]} ch, peak {peak:.2f}"


def step(name, fn):
    t = time.time()
    try:
        print(f"PASS  {name}: {fn() or ''} ({time.time() - t:.1f} s)", flush=True)
    except Exception as e:
        failures.append(name)
        print(f"FAIL  {name}: {e!r}", flush=True)


def main():
    models = {m["id"]: m for m in ok("/models")["models"] if m["status"] == "installed"}
    wanted = [m for m in sys.argv[1:] or models if m in models]
    if missing := set(sys.argv[1:]) - set(models):
        print("Not installed, skipped:", ", ".join(missing))
    tmp = tempfile.TemporaryDirectory(prefix="audio-studio-e2e-")
    unity = Path(tmp.name) / "Game"
    (unity / "Assets").mkdir(parents=True)
    (unity / "ProjectSettings").mkdir()
    project = ok("/projects", dict(name="E2E temporary", unity_path=str(unity)))["id"]
    voice = None

    def sound(mid, kind, seconds, prompt, **extra):
        def run():
            j = finish(ok(f"/generate/{kind}", dict(model_id=mid, project_id=project, prompt=prompt, duration=seconds, seed=11, **extra)))
            return "; ".join(check_audio(a["path"], seconds) for a in j["assets"])
        return run

    def music_loop():
        text = sound("ace-step", "music", 12, "Calm harp theme, 70 BPM", loop=True, loop_crossfade=2)()
        d, sr = sf.read(ok(f"/assets/{made[-1]}")["path"], always_2d=True)
        assert np.abs(d[-sr:]).max() > 0.01, "the loop ends in silence"
        return text

    def cancel():
        mid = next(m for m in ("sa3-small-sfx", "sa3-small-music", "sa3-medium") if m in wanted)
        kind = models[mid]["kinds"][0]
        j = ok(f"/generate/{kind}", dict(model_id=mid, prompt="Long wind over an open plain", duration=100, params={"steps": 30}))
        queued = ok(f"/generate/{kind}", dict(model_id=mid, prompt="Never rendered", duration=2))
        while ok(f"/jobs/{j['id']}")["status"] == "queued":
            time.sleep(0.2)
        time.sleep(3)
        ok(f"/jobs/{queued['id']}/cancel", {})
        t = time.time()
        ok(f"/jobs/{j['id']}/cancel", {})
        done = ok(f"/jobs/{j['id']}?wait=15")
        assert done["status"] == "cancelled" and not done["assets"], done
        assert ok(f"/jobs/{queued['id']}")["status"] == "cancelled"
        return f"running job stopped {time.time() - t:.1f} s after the request, queued job removed"

    def design(mid, language, text):
        def run():
            nonlocal voice
            j = finish(ok("/generate/voice-design", dict(model_id=mid, language=language, seed=3, name="E2E voice", text=text,
                          instruct="A calm middle-aged woman with a warm, low voice and a measured pace.")))
            new = ok("/voices", dict(name="E2E voice", asset_id=j["assets"][0]["id"], profile=dict(language=language)))["id"]
            if voice:
                ok(f"/voices/{voice}", method="DELETE")
            voice = new
            return check_audio(j["assets"][0]["path"])
        return run

    def dialogue(mid):
        def run():
            text = "dialogue_id,character,text,language\n" + "\n".join(
                f"e2e_{mid.replace('-', '_')}_{n},Guide,{t},{lang}" for n, (t, lang) in enumerate(
                    [("Welcome traveler.", "en"), ("Stay close to the fire tonight.", "en")]
                    + ([("Witaj w naszej wiosce.", "pl")] if "pl" in models[mid]["languages"] else [])))
            r = ok(f"/projects/{project}/lines/import", dict(format="csv", content=text))
            assert not r["errors"], r
            if voice:
                ok(f"/projects/{project}/assign-voice", dict(character="Guide", voice_id=voice))
            ids = [x["id"] for x in ok(f"/projects/{project}/lines") if x["dialogue_id"].startswith("e2e_" + mid.replace("-", "_"))]
            jobs = [finish(j | {"assets": []}) for j in ok("/dialogue/generate", dict(line_ids=ids, model_id=mid, seed=5))]
            for j in jobs:
                check_audio(j["assets"][0]["path"])
            lines = [x for x in ok(f"/projects/{project}/lines") if x["id"] in ids]
            assert all(x["asset"]["name"] == x["dialogue_id"] for x in lines)
            return f"{len(jobs)} lines"
        return run

    def edit_and_export():
        a = ok(f"/assets/{made[0]}")
        before = Path(a["path"]).read_bytes()
        ok(f"/assets/{a['id']}/edit", dict(edits=dict(trim_end=a["duration"] / 2, fade_out=0.1, normalize="peak")))
        assert Path(a["path"]).read_bytes() == before, "the original changed"
        body = dict(asset_ids=[a["id"]], project_id=project, format="ogg", sample_rate=48000)
        f = ok("/export", body)["files"][0]
        path = Path(f["path"] if isinstance(f, dict) else f)
        first = path.read_bytes()
        assert path.is_relative_to(unity / "Assets") and sf.info(path).samplerate == 48000
        code, _ = call("/export", body)
        assert code == 409 and path.read_bytes() == first, "an existing file must stay untouched"
        return str(path.relative_to(unity))

    try:
        for mid in wanted:
            if mid == "moss-sfx":
                step("Sound effect with MOSS-SoundEffect, two takes", sound(mid, "sfx", 2.25, "Sword hitting a wooden shield", variations=2))
                step("Looped effect with MOSS-SoundEffect", sound(mid, "sfx", 5, "Campfire crackling", loop=True, loop_crossfade=1, negative_prompt="voices"))
            elif mid == "sa3-small-sfx":
                step("Sound effect, two takes", sound(mid, "sfx", 2, "Sword hitting a wooden shield", variations=2))
                step("Seamless ambience loop", sound(mid, "ambience", 10, "Quiet forest at night, crickets", loop=True, loop_crossfade=2))
            elif mid == "sa3-small-music":
                step("Music", sound(mid, "music", 12, "Calm exploration theme, 80 BPM, harp and strings"))
            elif mid == "sa3-medium":
                step("Music with the Medium model", sound(mid, "music", 30, "Tense boss battle, 140 BPM, orchestral, drums, brass"))
            elif mid == "ace-step":
                step("Music with ACE-Step", sound(mid, "music", 20, "Lively tavern folk, lute, recorder, hand drum, 100 BPM"))
                step("Music loop with ACE-Step", music_loop)
        if any(m.startswith("sa3") for m in wanted):
            step("Cancel a running and a queued job", cancel)
        if "qwen3-voicedesign" in wanted:
            step("Design a voice", design("qwen3-voicedesign", "en", "The road north is closed, but there is another way through the hills. Follow the river."))
        if "chatterbox-mtl" in wanted:
            step("Dialogue batch with Chatterbox, English and Polish", dialogue("chatterbox-mtl"))
        if "qwen3-base" in wanted and voice:
            step("Dialogue batch with Qwen3-TTS Base", dialogue("qwen3-base"))
        if "voxcpm2" in wanted:
            step("Design a Polish voice with VoxCPM2", design("voxcpm2", "pl", "Droga na północ jest zamknięta, ale przez wzgórza prowadzi inna. Idź wzdłuż rzeki."))
            step("Dialogue batch with VoxCPM2, English and Polish", dialogue("voxcpm2"))
        if made:
            step("Edit without touching the original, export, refuse to overwrite", edit_and_export)
    finally:
        if voice:
            call(f"/voices/{voice}", method="DELETE")
        call(f"/projects/{project}", method="DELETE")
        if made:
            call("/assets/delete", dict(ids=made))
        tmp.cleanup()
    print(f"{len(failures)} failed" if failures else "All steps passed")
    sys.exit(bool(failures))


if __name__ == "__main__":
    main()
