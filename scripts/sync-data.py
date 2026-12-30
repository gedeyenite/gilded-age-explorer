#!/usr/bin/env python3
"""Sync data/characters.json into data/characters.js for zero-CORS file:// usage."""

from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent.parent
JSON_PATH = ROOT / "data" / "characters.json"
JS_PATH = ROOT / "data" / "characters.js"


def main() -> None:
    data = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    js_content = (
        "// Auto-generated from data/characters.json for local file:// fallback.\n"
        "// Run `python3 scripts/sync-data.py` after editing data/characters.json.\n"
        "window.GILDED_AGE_DATA = "
        + json.dumps(data, indent=2, ensure_ascii=False)
        + ";\n"
    )
    JS_PATH.write_text(js_content, encoding="utf-8")
    print(f"Synced {JS_PATH.relative_to(ROOT)} from {JSON_PATH.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
