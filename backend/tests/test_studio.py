"""Fast tests with a temporary data folder and no models. Real generation is covered by tests/e2e.py."""
import os
import tempfile

os.environ["AUDIO_STUDIO_DATA"] = tempfile.mkdtemp(prefix="audio-studio-test-")

import numpy as np
import pytest
from fastapi.testclient import TestClient

from studio import audio, config, db, main, models, unity
from studio.main import app
from studio.registry import BY_ID, MODELS, validate

SR = 44100


@pytest.fixture(scope="module")
def c():
    with TestClient(app, base_url="http://127.0.0.1") as client:
        yield client


def tone(seconds=2.0, freq=440, sr=SR, channels=2):
    t = np.arange(int(seconds * sr)) / sr
    return np.repeat((0.5 * np.sin(2 * np.pi * freq * t)).astype("float32")[:, None], channels, axis=1)


def add_asset(name="tone", kind="sfx", category="", **kw):
    i = db.new_id()
    path = config.OUTPUTS / f"{i}.wav"
    audio.write(path, tone(**kw), kw.get("sr", SR))
    return db.insert("assets", id=i, name=name, kind=kind, category=category, format="wav", path=str(path), prompt="p", license="L", model_id="m", saved=1, **audio.info(path))


def test_edits_never_touch_the_original(c):
    a = add_asset()
    before = open(a["path"], "rb").read()
    r = c.post(f"/api/assets/{a['id']}/edit", json={"edits": {"trim_start": 0.5, "trim_end": 1.5, "fade_out": 0.1, "normalize": "peak", "channels": 1, "sample_rate": 22050}}).json()
    v = r["versions"][0]
    assert v["duration"] == pytest.approx(1, abs=0.01) and v["channels"] == 1 and v["sample_rate"] == 22050
    assert open(a["path"], "rb").read() == before
    data, _ = audio.read(r["current_path"])
    assert np.abs(data).max() == pytest.approx(10 ** (-1 / 20), abs=0.02) and abs(data[-1, 0]) < 0.01


def test_processing():
    d = tone(1)
    quiet = np.concatenate([np.zeros((SR, 2), "float32"), d, np.zeros((SR, 2), "float32")])
    assert len(audio.process(quiet, SR, {"strip_silence": True})[0]) / SR == pytest.approx(1, abs=0.02)
    assert np.allclose(audio.process(d, SR, {"reverse": True})[0], d[::-1])
    loud, _ = audio.process(tone(2), SR, {"normalize": "loudness", "normalize_target": -20})
    import pyloudnorm
    assert pyloudnorm.Meter(SR).integrated_loudness(loud) == pytest.approx(-20, abs=0.3)
    with pytest.raises(ValueError):
        audio.process(d, SR, {"trim_start": 5, "trim_end": 6})


def test_loop_joins_without_a_jump():
    rng = np.random.default_rng(0)
    d = np.cumsum(rng.normal(0, 0.01, (SR * 4, 2)), axis=0).astype("float32")
    d /= np.abs(d).max() * 2
    out = audio.make_loop(d, SR, 1)
    assert len(out) == SR * 3
    assert np.abs(out[0] - out[-1]).max() < 0.02


def test_crossfade_and_mix(c):
    a, b = add_asset("a"), add_asset("b", freq=660, sr=22050, channels=1)
    r = c.post("/api/audio/crossfade", json={"first": a["id"], "second": b["id"], "seconds": 0.5, "name": "ab"}).json()
    assert r["duration"] == pytest.approx(3.5, abs=0.01)
    r = c.post("/api/audio/mix", json={"name": "bed", "duration": 10, "loop_crossfade": 1, "layers": [{"asset_id": a["id"]}, {"asset_id": b["id"], "gain_db": -12, "offset": 4, "loop": False}]}).json()
    assert r["duration"] == pytest.approx(10, abs=0.01) and r["channels"] == 2


def test_unity_export_refuses_to_overwrite(c, tmp_path):
    assert c.post("/api/projects", json={"name": "x", "unity_path": str(tmp_path)}).status_code == 422
    (tmp_path / "Assets").mkdir(), (tmp_path / "ProjectSettings").mkdir()
    p = c.post("/api/projects", json={"name": "Game", "unity_path": str(tmp_path)}).json()
    a, ui, line = add_asset("sword hit"), add_asset("click", category="UI"), add_asset("blacksmith_greeting_001", kind="speech")
    body = {"asset_ids": [a["id"], ui["id"], line["id"]], "project_id": p["id"]}
    assert c.post("/api/export", json=body).status_code == 200
    for f in ("SFX/sword_hit.wav", "UI/click.wav", "Voices/blacksmith_greeting_001.wav"):
        assert (tmp_path / "Assets/Audio" / f).stat().st_size > 1000
    target = tmp_path / "Assets/Audio/SFX/sword_hit.wav"
    target.write_bytes(b"mine")
    r = c.post("/api/export", json=body)
    assert r.status_code == 409 and len(r.json()["conflicts"]) == 3 and target.read_bytes() == b"mine"
    assert c.post("/api/export", json=body | {"overwrite": True}).status_code == 200 and target.read_bytes() != b"mine"
    r = c.post("/api/export", json=body | {"format": "ogg", "sample_rate": 48000, "channels": 1})
    assert r.status_code == 200 and audio.info(target.with_suffix(".ogg")) == {"duration": pytest.approx(2, abs=0.02), "sample_rate": 48000, "channels": 1}
    assert not [x for x in tmp_path.rglob("*partial*")]


def test_destinations_stay_inside_assets():
    for bad in ("../x", "Assets/../../x", "C:/x", "Library/x"):
        with pytest.raises(ValueError):
            unity.check_destinations({"sfx": bad})


def test_dialogue_import_and_consistent_voice(c):
    pid = c.post("/api/projects", json={"name": "D"}).json()["id"]
    csv = "\ufeffDialogue ID;Character;Language;Emotion;Text\ngreet_001;Kowal;pl;Friendly;Witaj, wędrowcze.\ngreet_001;Kowal;pl;;Duplikat\nbad id!;Kowal;pl;;x\ngreet_002;Kowal;en;;Hello"
    r = c.post(f"/api/projects/{pid}/lines/import", json={"format": "csv", "content": csv}).json()
    assert r["added"] == 2 and [e["row"] for e in r["errors"]] == [2, 3]
    assert c.get(f"/api/projects/{pid}/lines").json()[0]["text"] == "Witaj, wędrowcze."
    v = db.insert("voices", name="V", profile={}, reference_path="x", reference_text="", source="designed", params={})
    assert c.post(f"/api/projects/{pid}/assign-voice", json={"character": "Kowal", "voice_id": v["id"]}).json()["updated"] == 2
    c.post(f"/api/projects/{pid}/lines/import", json={"format": "json", "content": '{"lines":[{"id":"greet_003","character":"Kowal","text":"Hi"}]}'})
    assert c.get(f"/api/projects/{pid}/lines").json()[2]["voice_id"] == v["id"]


def test_transcript_and_line_settings_fit_the_model(c, monkeypatch):
    sent = []
    monkeypatch.setattr(main, "submit", lambda kind, r, extra, name: sent.append((r, extra)) or db.insert("jobs", kind=kind, model_id=r.model_id, params={}, status="done"))
    v = db.insert("voices", name="V", profile={"language": "pl"}, reference_path="x", reference_text="Cześć", source="designed", params={})
    for lang, model, text in [("pl", "voxcpm2", "Cześć"), ("en", "voxcpm2", ""), ("en", "qwen3-base", "Cześć")]:
        r = c.post("/api/generate/speech", json={"model_id": model, "text": "Hello", "language": lang, "voice_id": v["id"]})
        assert r.status_code == 200 and sent[-1][1]["reference_text"] == text
    pid = c.post("/api/projects", json={"name": "Two models"}).json()["id"]
    line = c.post(f"/api/projects/{pid}/lines", json={"dialogue_id": "a_1", "character": "A", "text": "Tak.", "language": "pl", "voice_id": v["id"], "params": {"exaggeration": 0.9, "cfg_weight": 0}}).json()
    assert c.post("/api/dialogue/generate", json={"line_ids": [line["id"]], "model_id": "voxcpm2"}).status_code == 200
    assert sent[-1][0].params == {"cfg_value": 2.0, "steps": 10}


def test_library_search_and_batch(c):
    ids = [add_asset(f"zebra {i}")["id"] for i in range(3)]
    assert len(c.get("/api/assets", params={"q": "zebra"}).json()) == 3
    r = c.patch("/api/assets", json={"ids": ids, "name": "hoof", "tags": ["animal"], "favorite": True}).json()
    assert [a["name"] for a in r] == ["hoof_01", "hoof_02", "hoof_03"]
    assert len(c.get("/api/assets", params={"tag": "animal", "favorite": True}).json()) == 3
    assert c.post("/api/assets/delete", json={"ids": ids}).json()["deleted"] == 3
    assert not os.path.exists(r[0]["current_path"])


def test_nothing_is_faked_or_substituted(c):
    body = {"model_id": "sa3-small-sfx", "prompt": "a door", "duration": 2}
    assert c.post("/api/generate/sfx", json=body).status_code == 409  # not installed
    assert c.post("/api/generate/music", json=body).status_code == 422  # wrong kind
    assert c.post("/api/generate/sfx", json=body | {"negative_prompt": "music"}).status_code == 422  # would have no effect
    assert c.post("/api/generate/sfx", json=body | {"params": {"cfg_scale": 3, "pitch": 1}}).status_code == 422
    r = c.post("/api/generate/speech", json={"model_id": "qwen3-base", "text": "Cześć", "language": "pl"})
    assert r.status_code == 422 and "does not support this language" in r.json()["detail"]
    moss = {"model_id": "moss-sfx", "prompt": "a door", "duration": 2, "negative_prompt": "music"}
    assert c.post("/api/generate/sfx", json=moss).status_code == 409  # its normal guidance already allows a negative prompt
    assert c.post("/api/generate/sfx", json=moss | {"params": {"cfg_scale": 1}}).status_code == 422
    assert c.post("/api/generate/sfx", json=moss | {"duration": 31}).status_code == 422
    ace = {"model_id": "ace-step", "prompt": "a tavern tune", "duration": 20}
    assert c.post("/api/generate/music", json=ace | {"negative_prompt": "vocals"}).status_code == 422
    assert c.post("/api/generate/music", json=ace | {"duration": 5}).status_code == 422
    assert c.post("/api/models/sa3-small-sfx/install", json={"accept_license": False}).status_code == 422


def test_only_this_computer(c):
    assert c.get("/api/health", headers={"Origin": "https://evil.example"}).status_code == 403
    assert c.get("/api/health", headers={"Host": "evil.example"}).status_code == 403


def test_registry_is_complete():
    from studio.models import MANIFEST
    for m in MODELS:
        assert set(m["files"]) == set(MANIFEST[m["id"]]) and (config.WORKERS / m["worker"]).exists()
        assert validate(m, {}).keys() == {p["key"] for p in m["params"]}
    assert "pl" in BY_ID["voxcpm2"]["languages"] and len(BY_ID["voxcpm2"]["languages"]) == 30
    assert "pl" in BY_ID["chatterbox-mtl"]["languages"] and "pl" not in BY_ID["qwen3-base"]["languages"]


def test_voice_upload_needs_permission(c, tmp_path):
    f = tmp_path / "v.wav"
    audio.write(f, tone(4), SR)
    def send(consent):
        return c.post("/api/voices/upload", data={"name": "Me", "consent": consent}, files={"file": f.open("rb")})
    assert send("false").status_code == 422
    v = send("true").json()
    assert audio.info(v["reference_path"]) == {"duration": pytest.approx(4, abs=0.05), "sample_rate": 24000, "channels": 1}


def test_removing_a_model_keeps_shared_files():
    small, music = BY_ID["sa3-small-sfx"], BY_ID["sa3-small-music"]
    folder = models.model_dir(small)
    for m in (small, music):
        for f in m["files"]:
            (folder / f).parent.mkdir(parents=True, exist_ok=True)
            (folder / f).touch()
            (folder / (f + ".xnnwc")).touch()
        models._marker(m).write_text(m["revision"])
    models.remove(small["id"])
    own = set(small["files"]) - set(music["files"])
    assert own and all(not (folder / f).exists() and not (folder / (f + ".xnnwc")).exists() for f in own)
    assert all((folder / f).exists() for f in music["files"])
    models.remove(music["id"])
    assert not [p for p in folder.rglob("*") if p.is_file()]


def test_voice_avatars(c):
    ref = config.VOICES / "ref.wav"
    audio.write(ref, tone(channels=1), SR)
    v = db.insert("voices", name="V", profile={}, reference_path=str(ref), reference_text="", source="designed", params={})
    url, png = f"/api/voices/{v['id']}/avatar", b"\x89PNG\r\n\x1a\n" + b"0" * 50
    files = lambda: {p.name for p in config.AVATARS.iterdir()}
    assert v["avatar"] is None and c.get(url).status_code == 404
    assert c.put(url, json={"preset": "knight", "color": "#4389E8"}).json()["avatar"] == {"preset": "knight", "color": "#4389E8"}
    assert c.put(url, json={"preset": "../x"}).status_code == 422 and c.put(url, json={"color": "red"}).status_code == 422
    assert c.post(url, files={"file": ("a.png", b"<svg onload=alert(1)>")}).status_code == 422
    first = c.post(url, files={"file": ("a.txt", png)}, data={"color": "#43B49D"}).json()["avatar"]["image"]
    assert c.get(url).content == png and c.get(url).headers["content-type"] == "image/png"
    second = c.post(url, files={"file": ("a.png", png)}).json()["avatar"]["image"]
    assert files() == {second} and first != second
    assert c.put(url, json={"color": "#111111"}).json()["avatar"]["image"] == second
    # Saving the other fields leaves the avatar alone, and a copy gets its own file.
    assert c.put(f"/api/voices/{v['id']}", json={"name": "W"}).json()["avatar"]["image"] == second
    copy = c.post(f"/api/voices/{v['id']}/duplicate").json()
    assert copy["avatar"]["image"] != second and len(files()) == 2
    c.delete(f"/api/voices/{copy['id']}")
    assert files() == {second}
    assert c.put(url, json={"preset": "elf"}).json()["avatar"] == {"preset": "elf", "color": ""} and not files()
    assert c.delete(url).json()["avatar"] is None
    c.delete(f"/api/voices/{v['id']}")


def test_old_database_gets_the_avatar_column(tmp_path):
    import sqlite3
    import subprocess
    import sys
    old = sqlite3.connect(tmp_path / "studio.db")
    old.execute("CREATE TABLE voices(id TEXT PRIMARY KEY, name TEXT, project_id TEXT, profile TEXT, reference_path TEXT, reference_text TEXT, source TEXT, model_id TEXT, params TEXT DEFAULT '{}', created REAL)")
    old.execute("INSERT INTO voices(id, name, profile) VALUES('a', 'Old', '{}')")
    old.commit()
    old.close()
    code = "from studio import db; print(db.query('SELECT name, avatar FROM voices'))"
    for _ in range(2):
        r = subprocess.run([sys.executable, "-c", code], env=os.environ | {"AUDIO_STUDIO_DATA": str(tmp_path)}, cwd=config.ROOT / "backend", capture_output=True, text=True)
        assert r.stdout.strip() == "[{'name': 'Old', 'avatar': None}]", r.stderr
