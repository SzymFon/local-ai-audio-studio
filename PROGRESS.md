# Progress

State on 31 December 2026. "Checked" means done on the computer described in [docs/PLAN.md](docs/PLAN.md) with real generated audio, not mocked results.

## Phase 1: Technical foundation

- [x] Hardware detection, shown in Overview
- [x] Local backend, limited to this computer
- [x] Model manager: download with progress, cancel, checksum, licence, removal, unloading when idle
- [x] Stable Audio 3 sound effects. Checked: real WAV files, right length, 44.1 kHz stereo
- [x] Speech with Chatterbox and Qwen3-TTS. Checked: English and Polish lines were turned back into text by a speech recogniser
- [x] WAV generation and playback

## Phase 2: Core interface

- [x] Sound effects: prompt, negative prompt, variations, seed, categories, progress, cancel, history
- [x] Voice Designer: design, preview, save, edit, duplicate, delete, voice from an authorised recording
- [x] Dialogues: characters, batch, single-line regeneration, CSV and JSON import, export by dialogue ID
- [x] Library: search, filters, folders, favourites, batch rename, delete, export
- [x] Projects with a Unity folder and destinations

## Phase 3: Advanced audio

- [x] Music with presets, Small and Medium models
- [x] Ambience with presets, seamless loops and a layer mixer
- [x] Editor: trim, fades, normalise, gain, silence removal, reverse, loop, channels, sample rate, joining with crossfade
- [x] WAV and OGG export that never overwrites without confirmation

## Phase 4: Agents and delivery

- [x] Local API with interactive reference
- [x] MCP server. Checked through the same connection type that Claude Code uses
- [x] Desktop window and launcher. Checked: start, close, question when a job is active, nothing left running
- [x] Unit tests, end-to-end test with every installed model, setup script

## Phase 5: Interface redesign

- [x] Design tokens for a dark and a light theme, one accent colour per module, own icon set (`frontend/src/index.css`, `icons.tsx`)
- [x] Grouped sidebar that collapses to icons, project selector, engine status
- [x] Voice avatars: built-in, uploaded, colour, removal; shown in voices, dialogues and selectors
- [x] Sound cards with real waveforms and the states playing, paused, selected, generating, done, failed
- [x] Forms kept between pages and restarts
- [x] Checked in the browser at 1440, 900 and 420 pixels wide, in both themes, with real generation, playback, editing and export
- [ ] Not compared with the visual mockup: the file was not among the attachments

## Phase 6: More models

- [x] VoxCPM2: Polish voices from a description, and dialogue in 30 languages. Checked: nine Polish lines in two versions turned back into text by a speech recogniser, next to the same lines from Chatterbox
- [x] ACE-Step 1.5: instrumental music from 10 s to 4 min. Checked: length, level, silence at the end and loops
- [x] MOSS-SoundEffect v2.0: the default for sound effects. Checked next to both Stable Audio models on seven descriptions, 17 or 18 sounds each, with a tool that scores how well a sound matches its description: 0.45 against 0.38 (Small SFX) and 0.35 (Medium). A small test, without a listener
- [x] Voice Designer lists the languages of all installed voice models and switches to one that speaks the chosen language

## Not done or not checked

- [ ] Stable Audio Open Small and MOSS-TTS are not integrated; reasons are in the plan
- [ ] Not tested on a computer other than this one, nor with a clean Windows without uv, Node.js and FFmpeg
- [ ] Export was tested with a folder laid out like a Unity project, not inside a running Unity editor
- [ ] The MCP server was not added to anyone's Claude configuration
- [ ] Sound quality was checked by measurement and speech recognition, not by a person listening
