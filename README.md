# Peds Study Lab

A study website: lessons, notes, MCQs, flashcards and a progress tracker.

## How the folders work

| Thing | What it is |
|---|---|
| `index.html` | The page itself. Don't touch. |
| `css/style.css` | Colours and layout. |
| `js/app.js`, `js/loader.js` | The program. Don't touch. |
| `data/manifest.json` | **The list of lessons.** One line per lesson. |
| `data/config.json` | Doctor names, subject names, NotebookLM links. |
| `data/<id>.json` | **One file per lesson** (notes + questions + written cases). |

## Add a new lesson

1. In the `data` folder, create a new file called `<id>.json` (for example `asthma.json`) and paste the lesson JSON into it.
2. Open `data/manifest.json`, click the pencil, and add a line **before the last `]`**:
   ```json
   ,{ "id": "asthma", "file": "data/asthma.json" }
   ```
   (note the comma at the start, and that `id` matches the `id` inside the lesson file)
3. Commit. Wait about a minute, then refresh the site with Ctrl+Shift+R (Cmd+Shift+R on Mac).

If something is wrong, the site shows a yellow box saying which file has the problem.

## Edit an existing lesson

Open `data/<id>.json`, click the pencil, change the text, commit.

## Photos in the Image atlas

Every atlas card shows a **real photo** (from Wikimedia Commons) or a grey "No photo yet" box. No drawn or AI pictures.

- Tap **✏️ Edit photos** at the top of the atlas to show the editing buttons (tap **Done editing** to hide them again).
- Tap any picture to view it full size (tap it again to zoom).
- Tap **🔎 Find a real photo** (or **🖼️ Change photo**) on a card, then tap the picture that matches.
- Tap **✨ Auto-find photos for empty cards** to fill all empty cards in the current view. Check each one after revealing it, then tap **✓ Correct**.
- Your choices are saved on your device. To keep them for good (and on every device), tap **⬇️ Save my photo list**, then upload the downloaded `images.json` into the `data` folder on GitHub (it replaces the old one).
- You can also drag `images.json` onto the site to restore a saved photo list.

## Cloud sync (phone <-> laptop)

Open **Save / Restore** and follow the 3 steps under **Cloud Sync**. It stores your progress in a *secret Gist* in your own GitHub account, using a token that can only touch Gists. Do the 3 steps once on each device. After that it syncs by itself.
