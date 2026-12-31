"""Developer tool: records size and checksum of every pinned model file in studio/manifest.json."""
import json
from pathlib import Path

import httpx

from studio.registry import MODELS

out = {}
for m in MODELS:
    info = httpx.get(f"https://huggingface.co/api/models/{m['repo']}/revision/{m['revision']}?blobs=true", timeout=60).json()
    by = {s["rfilename"]: s for s in info["siblings"]}
    out[m["id"]] = {f: {"size": by[f]["size"], "sha256": by[f].get("lfs", {}).get("sha256"), "blob": by[f]["blobId"]} for f in m["files"]}
Path(__file__).with_name("studio").joinpath("manifest.json").write_text(json.dumps(out, indent=1))
