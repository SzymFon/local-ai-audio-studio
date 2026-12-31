"""Talks to mcp_server.py the way Claude Code does: over stdio. Makes one short real sound and removes it.

    .venv/Scripts/python.exe tests/mcp_check.py
"""
import asyncio
import json
import sys
from pathlib import Path

import httpx
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

SERVER = Path(__file__).parents[1] / "mcp_server.py"


async def main():
    async with stdio_client(StdioServerParameters(command=sys.executable, args=[str(SERVER)])) as (r, w), ClientSession(r, w) as s:
        await s.initialize()
        print("Tools:", ", ".join(t.name for t in (await s.list_tools()).tools))

        async def tool(name, /, **args):
            result = await s.call_tool(name, args)
            text = "\n".join(c.text for c in result.content)
            if result.is_error:
                raise RuntimeError(f"{name}: {text}")
            return result.structured_content.get("result", result.structured_content) if result.structured_content else json.loads(text)

        print("Installed:", ", ".join(m["id"] for m in await tool("list_models") if m["status"] == "installed"))
        job = await tool("generate_sound_effect", prompt="Short wooden door knock, three hits", duration=1.5, category="Interactions", name="mcp_check")
        while job["status"] in ("queued", "running"):
            job = await tool("wait_for_job", job_id=job["id"])
        assert job["status"] == "done", job
        a = job["assets"][0]
        assert Path(a["path"]).stat().st_size > 1000
        print("Sound:", a["path"])
        edited = await tool("process_audio", asset_id=a["id"], edits={"fade_out": 0.2, "normalize": "peak"})
        assert edited["path"] != a["path"]
        assert any(x["id"] == a["id"] for x in await tool("search_assets", query="mcp_check"))
        try:
            await tool("generate_music", prompt="x y", model_id="chatterbox-mtl")
        except RuntimeError as e:
            print("Clear error for a wrong model:", e)
        httpx.post("http://127.0.0.1:8765/api/assets/delete", json={"ids": [a["id"]]}).raise_for_status()
        print("MCP check passed")


asyncio.run(main())
