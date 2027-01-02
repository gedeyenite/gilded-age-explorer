# The Gilded Age Explorer

A lightweight, zero-build, mobile-first companion web app for HBO's *The Gilded Age*, designed to run smoothly on **GitHub Pages** and feel like a native app on **iPhone (Safari → Add to Home Screen)** as well as desktop browsers.

## Features

- **Dedicated iOS, iPad & Laptop Views:** Automatically adapts across iPhone (`< 768px`, 2-column grid + swipe-to-dismiss bottom sheet), iPad (`768px–1179px`, split-view grid + sticky sidebar), and Laptop/Desktop (`>= 1180px`, 4-column grid + wide dossier), plus an interactive **iOS · iPad · Laptop** view switcher on tablets and laptops.
- **Seasons 1–4 + Spoiler-Free Episode Shield:** Switch between all four aired seasons (Season 1: 9 episodes; Seasons 2–4: 8 episodes each), and advance episode-by-episode using either the episode dropdown, Prev/Next steppers, or individual episode buttons (`E1`–`E9`). Characters appear only when they debut, and bios, names, households, and relationships progressively unlock with zero future-episode spoilers (remembered automatically via `localStorage`).
- **Household Filter Pills & Spoiler-Safe Search:** Filter across all 6 households (`Van Rhijn / Brook`, `Van Rhijn Staff`, `The Russells`, `Russell Staff`, `The Scotts & Press`, `High Society`) or search only through content unlocked up to your current episode.
- **Interactive Relationship Network:** Tap any character to read their episode-scoped dossier and highlight all directly connected characters across the grid while dimming unrelated cards. Tap any linked character to jump right to their profile.
- **Graceful Portrait Fallbacks:** Automatically renders `images/{id}.png` when present and falls back cleanly to household-colored monogram initials when a portrait hasn't been added yet.
- **Zero Build Step & Offline-Friendly:** Works both over HTTP/Vercel/GitHub Pages (`data/characters.json`) and when double-clicking `index.html` directly via `file://` (`data/characters.js` fallback).

---

## Project Structure

```text
gilded-age-explorer/
├── index.html              # Mobile-first shell + iOS Add to Home Screen meta tags
├── manifest.json           # Web app manifest for standalone home-screen launch
├── css/
│   └── styles.css          # Dark mode, antique gold palette, responsive grid & mobile sheet
├── js/
│   └── app.js              # Dynamic rendering, season switcher, filters, network highlight
├── data/
│   ├── characters.json     # Canonical decoupled data source (edit this!)
│   └── characters.js       # Auto-synced JS fallback for zero-CORS file:// testing
├── images/
│   ├── app-icon.svg        # Vector app icon
│   ├── apple-touch-icon.png# 180×180 iOS Home Screen icon
│   └── {id}.png            # Character portraits (e.g. marian.png, bordens.png)
├── scripts/
│   └── sync-data.py        # Syncs data/characters.json → data/characters.js
├── .gitignore
└── README.md
```

---

## Local Testing

### Option 1: Instant Double-Click (`file://`, No Server Needed)
Simply double-click `index.html` to open it in Safari or Chrome. The app automatically loads `data/characters.js` so there are zero CORS errors.

> **Tip:** Whenever you edit `data/characters.json`, run the sync script so the `file://` fallback stays up to date:
> ```bash
> python3 scripts/sync-data.py
> ```

### Option 2: Local HTTP Server (Matches GitHub Pages)
Run a built-in Python static server from the project root so the app fetches `data/characters.json` directly:

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

---

## Adding Character Portraits (`.png`)

All **32 Season 1 characters** already have portraits installed in `images/`. For future seasons or replacements, you have two super easy options:

### Option A: One-Command Helper Script (Auto-Crops & Converts to PNG)
```bash
# From any local photo (JPG, PNG, WEBP, HEIC):
python3 scripts/add-headshot.py dashiell ~/Downloads/dashiell.jpg --push

# Or pull directly from The Gilded Age Wiki by character name:
python3 scripts/add-headshot.py dashiell --wiki "Dashiell Montgomery" --push
```
Adding `--push` commits and pushes to GitHub, which triggers an automatic Vercel deploy (~15 seconds).

### Option B: Manual Drop-In
Drop any square `.png` into `images/{id}.png` and run `git add images/ && git commit -m "feat: add portrait" && git push`.

### Character ID Reference (32 Season 1 Characters)
- **Van Rhijn / Brook (`van-rhijn`):** `marian`, `agnes`, `ada`, `oscar`
- **Van Rhijn Staff (`van-rhijn-staff`):** `bannister`, `armstrong`, `bauer`, `bridget`, `jack`
- **The Russells (`russell`):** `bertha`, `george`, `larry`, `gladys`
- **Russell Staff (`russell-staff`):** `turner`, `church`, `bruce`, `watson`, **`bordens`** *(Chef Baudin / Borden → `images/bordens.png`)*
- **The Scotts (`scott`):** `peggy`, `arthur`, `dorothy`
- **High Society (`society`):** `astor`, `ward`, `aurora`, `raikes`, `john`, `charles` *(Charles Fane)*, `anne` *(Anne Morris)*, `patrick` *(Patrick Morris)*, `chamberlain` *(Mrs. Sylvia Chamberlain)*, `carrie` *(Carrie Astor)*, `mamie` *(Mrs. Mamie Fish)*

Any character without a matching `.png` automatically displays their colored monogram initials.

---

## Developer Maintenance Guide

### How to Add a New Character
1. Open `data/characters.json` and append an entry to the `characters` array:
   ```json
   {
     "id": "dashiell",
     "name": "Dashiell Montgomery",
     "initials": "DM",
     "actor": "David Furr",
     "household": "society",
     "role": "Agnes's Nephew",
     "seasons": {
       "2": {
         "status": "Widowed cousin arriving in New York",
         "bio": "Agnes's charming widowed nephew who takes an interest in Marian.",
         "relationships": [
           { "target": "agnes", "type": "Aunt", "note": "Agnes's favored relative." },
           { "target": "marian", "type": "Suitor", "note": "Pursues Marian during Season 2." }
         ]
       }
     }
   }
   ```
2. *(Optional)* Drop `images/dashiell.png` into `images/`.
3. Run `python3 scripts/sync-data.py` to update `data/characters.js`.

### How to Add a New Season (Season 2, Season 3, etc.)
1. In `data/characters.json`, under `meta.seasons`, set `"available": true` on Season 2 (or add a new season object like `"id": "3"`).
   - *Note:* The app also auto-enables any season in `meta.seasons` as soon as at least one character has an entry for it.
2. For each character appearing in that season, add a `"2"` block inside their `seasons` object:
   ```json
   "seasons": {
     "1": {
       "status": "...",
       "bio": "...",
       "relationships": [ ... ]
     },
     "2": {
       "status": "Leading the Metropolitan Opera campaign",
       "bio": "Updated Season 2 bio...",
       "relationships": [
         { "target": "astor", "type": "Opera War Rival", "note": "Battles Mrs. Astor over the Academy vs. the Met." }
       ]
     }
   }
   ```
3. Run `python3 scripts/sync-data.py`, commit, and push—no HTML, CSS, or JS changes required!

---

## Live Hosting (Vercel Auto-Deploy)

- **Live URL (no login required):** https://gilded-age-explorer.vercel.app/
- Connected directly to `gedeyenite/gilded-age-explorer` (`main` branch). Any `git push` updates the live site automatically in ~15 seconds.

### Installing on iPhone & iPad (Safari → Add to Home Screen)
1. Open **https://gilded-age-explorer.vercel.app/** in **Safari** on iPhone or iPad.
2. Tap the **Share** button (square with upward arrow).
3. Scroll down and tap **Add to Home Screen**.
4. Tap **Add** — it will appear with the custom gold `GA` app icon and launch full-screen without Safari's address bar.
