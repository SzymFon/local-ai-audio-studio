# Local API and MCP server

Both need the studio's backend on this computer. It listens only on `http://127.0.0.1:8765` and rejects requests from other websites. There is no password: any program running on this computer can use it.

## REST API

The complete, interactive reference is at <http://127.0.0.1:8765/docs> while the studio runs; the machine-readable version is at `/openapi.json`.

| Task | Request |
|---|---|
| List models, limits and parameters | `GET /api/models` |
| Install or remove a model | `POST /api/models/{id}/install`, `DELETE /api/models/{id}` |
| Generate | `POST /api/generate/sfx`, `/music`, `/ambience`, `/speech`, `/voice-design` |
| Generate project lines in a batch | `POST /api/dialogue/generate` |
| Check progress | `GET /api/jobs/{id}?wait=30` (answers when the job ends, or after 30 seconds) |
| Cancel | `POST /api/jobs/{id}/cancel` |
| Create a voice | `POST /api/voices`, `POST /api/voices/upload` |
| Voice avatar: choose, upload, remove | `PUT`, `POST` or `DELETE /api/voices/{id}/avatar` |
| Search sounds | `GET /api/assets?q=sword&kind=sfx&saved=all` |
| Edit, join, mix | `POST /api/assets/{id}/edit`, `/api/audio/crossfade`, `/api/audio/mix` |
| Import a dialogue script | `POST /api/projects/{id}/lines/import` |
| Export to Unity | `POST /api/export` |

Generation returns a job at once. Jobs run one after another. Parameters that a model does not support are refused with an explanation, never ignored.

### Example

```python
import httpx

api = httpx.Client(base_url="http://127.0.0.1:8765/api", timeout=90)
job = api.post("/generate/sfx", json={"model_id": "sa3-small-sfx", "prompt": "heavy steel sword swing, whoosh", "duration": 2, "name": "sword_swing"}).json()
while job["status"] in ("queued", "running"):
    job = api.get(f"/jobs/{job['id']}", params={"wait": 30}).json()
print(job["status"], job["error"], [a["current_path"] for a in job.get("assets", [])])
```

### Export and existing files

`POST /api/export` writes nothing and answers `409` with a `conflicts` list when any target file exists. Ask the person who owns the project, then send the same request with `"overwrite": true`.

## MCP server for Claude and other agents

The server uses standard input and output and starts the backend when it is not running. A backend started this way can stop when the agent's session ends, so open the app first if you want to keep using it. For Claude Code, run this in the `audio-studio` folder in PowerShell:

```powershell
claude mcp add --scope user audio-studio -- "$PWD\backend\.venv\Scripts\python.exe" "$PWD\backend\mcp_server.py"
```

For Claude Desktop or another client, add this to its MCP configuration with your own path:

```json
{
  "mcpServers": {
    "audio-studio": {
      "command": "C:\\path\\to\\audio-studio\\backend\\.venv\\Scripts\\python.exe",
      "args": ["C:\\path\\to\\audio-studio\\backend\\mcp_server.py"]
    }
  }
}
```

### Tools

| Tool | Purpose |
|---|---|
| `list_models` | Installed models, limits, parameters, licences |
| `generate_sound_effect`, `generate_music`, `generate_ambience` | Queue audio |
| `design_voice`, `create_voice_profile`, `list_voices` | Make and reuse character voices |
| `generate_dialogue` | Queue one spoken line |
| `wait_for_job`, `get_job`, `cancel_job` | Follow or stop a job |
| `process_audio` | Trim, fade, normalise, loop, resample; the original stays |
| `search_assets`, `save_to_library`, `list_projects` | Find and organise |
| `export_to_unity` | Copy into the project's Unity folders |

An agent cannot install models: accepting a licence is left to you in Model Manager.

Example request: *"Generate a two-second sword swing, wait for it, and export it to my Unity project as sword_swing."* The usual order is `generate_sound_effect`, `wait_for_job`, `export_to_unity`.
