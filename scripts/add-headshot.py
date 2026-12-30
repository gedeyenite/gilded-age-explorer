#!/usr/bin/env python3
"""Add or update a character headshot as a clean 240x240 PNG in images/{id}.png.

Usage:
  # From a local image file (JPG, PNG, WEBP, HEIC):
  python3 scripts/add-headshot.py <character_id> /path/to/photo.jpg

  # Fetch automatically from The Gilded Age Wiki by character name:
  python3 scripts/add-headshot.py <character_id> --wiki "Dashiell Montgomery"

  # Optional: auto-commit and push to trigger Vercel deploy:
  python3 scripts/add-headshot.py <character_id> /path/to/photo.jpg --push
"""

import argparse
import json
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IMAGES_DIR = ROOT / "images"


def fetch_wiki_image_url(title: str) -> str:
    url = (
        "https://thegildedage.fandom.com/api.php?"
        "action=query&prop=pageimages&piprop=original|thumbnail&pithumbsize=600"
        "&format=json&redirects=1&titles=" + urllib.parse.quote(title)
    )
    req = urllib.request.Request(url, headers={"User-Agent": "GildedAgeExplorer/1.0"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode())
    pages = data.get("query", {}).get("pages", {})
    for page in pages.values():
        src = page.get("thumbnail", {}).get("source") or page.get("original", {}).get("source")
        if src:
            return src
    raise SystemExit(f"No wiki image found for '{title}'.")


def crop_to_square_png(src_path: Path, dst_path: Path, size: int = 240) -> None:
    info = subprocess.check_output(
        ["sips", "-g", "pixelWidth", "-g", "pixelHeight", str(src_path)], text=True
    )
    w = int([line.split(":")[1].strip() for line in info.splitlines() if "pixelWidth" in line][0])
    h = int([line.split(":")[1].strip() for line in info.splitlines() if "pixelHeight" in line][0])
    side = min(w, h)
    offset_y = max(1, int((h - side) * 0.10)) if h > w else 1
    offset_x = max(1, int((w - side) / 2)) if w > h else 1

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        cropped = Path(td) / "cropped.png"
        subprocess.check_call(
            [
                "sips",
                "-s",
                "format",
                "png",
                "--cropOffset",
                str(offset_y),
                str(offset_x),
                "-c",
                str(side),
                str(side),
                str(src_path),
                "--out",
                str(cropped),
            ],
            stdout=subprocess.DEVNULL,
        )
        subprocess.check_call(
            ["sips", "-Z", str(size), str(cropped), "--out", str(dst_path)],
            stdout=subprocess.DEVNULL,
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Add a cropped 240x240 PNG headshot.")
    parser.add_argument("character_id", help="Character ID (e.g. charles, bordens, dashiell)")
    parser.add_argument("source", nargs="?", help="Path to local image file")
    parser.add_argument("--wiki", help="Character page title on The Gilded Age Wiki")
    parser.add_argument("--push", action="store_true", help="Git add, commit, and push")
    args = parser.parse_args()

    if not args.source and not args.wiki:
        parser.error("Provide either a local image path or --wiki \"Character Name\".")

    out_path = IMAGES_DIR / f"{args.character_id}.png"

    with tempfile.TemporaryDirectory() as td:
        if args.wiki:
            img_url = fetch_wiki_image_url(args.wiki)
            src_file = Path(td) / "wiki_source"
            req = urllib.request.Request(img_url, headers={"User-Agent": "GildedAgeExplorer/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                src_file.write_bytes(resp.read())
        else:
            src_file = Path(args.source).expanduser().resolve()
            if not src_file.is_file():
                sys.exit(f"File not found: {src_file}")

        crop_to_square_png(src_file, out_path)

    print(f"Saved {out_path.relative_to(ROOT)} (240x240 PNG)")

    if args.push:
        subprocess.check_call(["git", "-C", str(ROOT), "add", str(out_path)])
        subprocess.check_call(
            [
                "git",
                "-C",
                str(ROOT),
                "commit",
                "-m",
                f"feat: add portrait for {args.character_id}\n\nCreated with the assistance of Gemini and the Antigravity app.",
            ]
        )
        subprocess.check_call(["git", "-C", str(ROOT), "push", "origin", "main"])
        print("Pushed to main — Vercel will auto-deploy in ~15 seconds.")


if __name__ == "__main__":
    main()
