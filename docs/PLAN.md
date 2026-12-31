# Technical plan and decisions

## The computer it was built on

| Part | Found |
|---|---|
| System | Windows 11 Home |
| Processor | AMD Ryzen 7 7800X3D, 8 cores, 16 threads |
| Memory | about 31 GB |
| Graphics | NVIDIA RTX 5070 Ti, 16 GB |
| Free disk | about 300 GB at the start |
| Tools | uv, Node.js 24, FFmpeg 8.1; Python 3.12 is managed by uv |

The card needs PyTorch built for CUDA 12.8 or newer, so the speech engines use PyTorch 2.8 with that build.

## Decisions

| Question | Choice | Reason |
|---|---|---|
| Desktop window | Electron | Node.js was already installed. Tauri needs the Rust toolchain, which was not. |
| Model isolation | One process and one Python environment per engine | The engines need conflicting packages. Stopping a process also frees all its memory and makes cancel reliable. |
| Queue | One job at a time, one model loaded | Keeps 16 GB of graphics memory safe and progress predictable. |
| Stable Audio 3 | Stability AI's official LiteRT build, on the processor | The standard checkpoints need a gated Hugging Face account. This official build does not, and leaves the graphics card to speech. |
| Polish voices | VoxCPM2 | Added later. Designs voices in Polish, which Qwen3-TTS cannot do, and also speaks dialogue. |
| Sound effects | MOSS-SoundEffect v2.0 | Added later. Apache 2.0 and closer to the description than Stable Audio in our test; needs the graphics card. Woosh by Sony AI was left out because its licence forbids commercial use. |
| Longer music | ACE-Step 1.5 | Added later. MIT licence; needs the graphics card. The Stable Audio models stay for computers without one. |
| Polish dialogue | Chatterbox Multilingual v3 | Qwen3-TTS does not support Polish. Installed from a pinned official commit, because the published package cannot load v3. |
| Character consistency | Every line uses the same saved reference recording | A new design from the same words gives a different voice each time. |
| Model downloads | Fixed revisions with checksums, from the developers' Hugging Face pages only | No checkpoints from unknown sources, and no silent changes. |
| Editing | FFmpeg and NumPy, new version per edit | Originals stay untouched. |

## Not included

- **Stable Audio Open Small:** its download is behind a Hugging Face account that accepted the terms. Stable Audio 3 Small SFX covers the same job and also runs without a graphics card.
- **MOSS-TTS:** optional in the plan, a 9 GB download, and Chatterbox already covers Polish and English.

## Phases

1. Hardware check, backend, model manager, first real sound effect and speech
2. Interface: effects, voices, dialogue, library, projects
3. Music, ambience, editor, batch work, Unity export
4. API, MCP server, documentation, end-to-end tests

The state of each is in [PROGRESS.md](../PROGRESS.md).
