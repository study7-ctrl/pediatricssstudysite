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
