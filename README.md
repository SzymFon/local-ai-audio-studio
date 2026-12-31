# Local AI Audio Studio

A desktop app that generates game audio on your own computer: sound effects, music, ambience, character voices and dialogue. No paid API, no subscription, no credits. The internet is used only for setup and for the models you choose to download.

## Start

1. Double-click `start.cmd`. The first start runs `setup.ps1`, which installs everything into this folder. If uv, Node.js 22.12+ or FFmpeg is missing, it asks before it installs them with winget.
2. Open **Model Manager** and install the models you want. Nothing is downloaded before you choose it and accept its licence.
3. Create a project in **Projects** and choose your Unity folder, if you have one.

Run `setup.ps1` again after you change the code or update. Close the app first.

The window starts the backend and stops it on close. If audio is still being generated, it asks first. If the backend was already running, for example because an agent started it, the window leaves it running.

## Requirements

- Windows 10 or 11 with 16 GB of memory or more
- For speech and voice design: an NVIDIA graphics card with 5 to 7 GB of free memory, depending on the model
- For music with ACE-Step: an NVIDIA graphics card with about 9 GB of free memory
- For sound effects with MOSS-SoundEffect: an NVIDIA graphics card with about 8 GB of free memory
- For sound effects, music and ambience with Stable Audio: only the processor

## Models

| Model | Used for | Download | Runs on | Licence | Commercial use |
|---|---|---|---|---|---|
| MOSS-SoundEffect v2.0 | Effects up to 30 s, the default | 11.2 GB | NVIDIA, about 8 GB | Apache 2.0 | Yes |
| Stable Audio 3 Small SFX | Effects, ambience | 2.7 GB | Processor | Stability AI Community | Free under US$1M yearly revenue, registration required |
| Stable Audio 3 Small Music | Music up to 2 min | 2.7 GB | Processor | Stability AI Community | As above |
| Stable Audio 3 Medium | Music, effects and ambience up to 6 min 20 s | 2.5 GB | Processor | Stability AI Community | As above |
| ACE-Step 1.5 | Instrumental music, 10 s to 4 min | 10.1 GB | NVIDIA, about 9 GB | MIT | Yes |
| VoxCPM2 | Voices from a description and dialogue, 30 languages with Polish | 5.0 GB | NVIDIA, about 7 GB | Apache 2.0 | Yes |
| Chatterbox Multilingual v3 | Dialogue, 23 languages with Polish | 3.2 GB | NVIDIA, about 5 GB | MIT | Yes |
| Qwen3-TTS VoiceDesign 1.7B | Voices from a description | 4.5 GB | NVIDIA, about 6 GB | Apache 2.0 | Yes |
| Qwen3-TTS Base 1.7B | Dialogue, 10 languages, no Polish | 4.5 GB | NVIDIA, about 6 GB | Apache 2.0 | Yes |

The Stable Audio models share some files, and each writes a cache about as big as itself on first use: all three together take about 11 GB. Each engine also needs its own Python environment; the speech environments are several GB each. This table is a summary, not legal advice. Read the licence linked in Model Manager before you publish a game.

## Interface

- The sidebar groups the tools into Create, Library and System. It can shrink to icons only. The project selector and the engine status are at the bottom.
- The theme is dark at first. Change it to light in **Settings**.
- Model settings are under **Advanced Settings** on each page. Forms keep what you typed when you change page or restart.
- Each saved voice can have an avatar: one of the built-in pictures, your own picture, or initials on a colour. Pictures you upload stay in `data/avatars`.

## Limits to know about

- **Stable Audio 3** uses Stability AI's own processor build (LiteRT), because the standard checkpoints require a Hugging Face account that accepted the terms. Medium is the 8-bit build.
- **MOSS-SoundEffect** makes mono sound and reads English and Chinese. A short hit can start a second or two into the clip; cut the silence in the editor.
- **A negative prompt** needs *Prompt guidance* above 1 and doubles the generation time.
- **Emotions:** no installed dialogue model supports named emotions. Chatterbox has an intensity slider. The emotion you write on a line is a note for you, kept as a tag; it is not sent to the model.
- **Polish:** Qwen3-TTS does not speak it. Design a Polish voice with VoxCPM2, then use VoxCPM2 or Chatterbox for the lines. A voice designed in English can speak Polish with Chatterbox; set *Reference adherence* to 0 to reduce the accent.
- **VoxCPM2 needs a voice.** It has no built-in one. It follows a voice most closely when the line is in the language of the voice.
- **ACE-Step** makes instrumental tracks only and takes no negative prompt. A tempo such as 90 BPM in the description is passed on as an exact setting. Tracks end with a fade and up to a few seconds of silence; choose *Loop* for music that repeats.
- **Chatterbox** adds an inaudible watermark to its speech.
- **Pitch, speed and tone** in a voice profile are part of the description sent to VoiceDesign. They are not effects applied later.
- **Very quiet results** are raised to a usable level, and results that would clip are lowered. The sound's details then show by how much.
- **Loops** are made by blending the end into the start. The models themselves do not generate loops.
- **Not integrated:** Stable Audio Open Small (its download requires a Hugging Face account that accepted the terms) and MOSS-TTS (optional in the plan). Model Manager lists both with the reason. The studio never swaps one model for another.

## Your files

Everything is in `data/`: the database, generated sounds, voices, models and logs. Back up `studio.db`, `outputs`, `voices` and `avatars` to keep your work. Editing adds a version and never changes the original. Export copies files into your game and never replaces an existing one unless you confirm.

## Dialogue import

CSV (UTF-8) or JSON with these fields. `dialogue_id`, `character` and `text` are required.

```csv
dialogue_id,character,language,emotion,text
blacksmith_greeting_001,Blacksmith,en,Friendly,"Welcome, traveler. Looking for a new blade?"
```

The exported file is `blacksmith_greeting_001.wav`.

## For coding agents and scripts

See [docs/API.md](docs/API.md) for the REST API and the MCP server for Claude.

## Structure

| Folder | Content |
|---|---|
| `backend/studio` | FastAPI server, queue, database, audio editing, Unity export |
| `backend/mcp_server.py` | MCP server |
| `workers` | One adapter per engine, each run in its own Python environment |
| `frontend` | React, TypeScript and Tailwind interface |
| `desktop` | Electron window |
| `docs` | [Plan and decisions](docs/PLAN.md), [API and MCP](docs/API.md) |

[PROGRESS.md](PROGRESS.md) lists what is done and how it was checked.

### Add a model

1. Describe it in `backend/studio/registry.py`: repository, pinned revision, files, licence, limits and supported parameters.
2. Add its files, sizes and checksums to `backend/studio/manifest.json`.
3. Add an adapter to `workers/` that uses `workers/common.py`, and its packages to `workers/runtimes/`.

The interface, API and MCP server show it automatically.

### Tests

```powershell
cd backend
.venv\Scripts\python.exe -m pytest tests\test_studio.py   # quick, no models
.venv\Scripts\python.exe tests\e2e.py                     # real audio with every installed model; the studio must be running
.venv\Scripts\python.exe tests\mcp_check.py               # the MCP server with a real sound
```

## Problems

- **The backend does not start:** read `data/logs/server.log`. Another program may use port 8765; set `AUDIO_STUDIO_PORT` to another number.
- **A model runs out of graphics memory:** close other programs that use the card, then try again. The studio keeps one model loaded and unloads it after five minutes without work; you can change this in Settings.
- **A download stops:** press Install again.
