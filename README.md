# AD Tool

Find references, collect them on a canvas and make images from them. Runs in the browser on your own computer.

**[Try the demo](https://anadrake.github.io/ADTool/)** in your browser. Its searches and results were saved ahead of time.

## Set it up

Needs [Node](https://nodejs.org) 22 or newer.

1. Download this code (green **Code** button, then **Download ZIP**, or `git clone`).
2. In its folder, run `npm install`, then `npm start`.
3. Open http://localhost:4317.
4. Open Settings (top right) and add your own keys.

| Key | What it is for | Cost |
| --- | --- | --- |
| Nano Banana (Google) or GPT Image (OpenAI) | Making images. Nano Banana also writes the search words for More Like This | Paid per image |
| OpenRouter | Four more image models with one key: Muse Image 2, FLUX 3.1, Qwen Image 3 and Seedream 5.5 | Paid per image, about 1 to 5 cents at 1K and 2K |
| SerpApi | Searching Pinterest, Google Images, Instagram and Behance | Has a free monthly allowance |
| Serper | More Like This | Starts with free credits |
| Smithsonian, Europeana | Two more museum collections | Free |

Every key is optional. Without any, you can still search the other museums and arrange images on the canvas. Keys are saved in a file called `.env` on your computer, which git ignores, and go only to the service they belong to. You can also fill in that file by hand: copy `.env.example`.

On a Mac you can double-click `Start AD Tool.command` instead of step 2. It closes a copy that is still running, builds the newest version and opens the page.

Projects save themselves to `data/`, which git ignores along with `.env`.

## What works so far

Start screen, searches, canvas, generating, editing, and connecting services under Settings. Everything on the canvas is used: press Generate, and ask for changes in words under a finished image. **More Like This** on a search image finds others in the same style: Google writes search words for the image, Serper runs them (10 credits a click), and this computer sorts the results by look. Museums fill in after. The first use downloads about 120 MB into `data/models`.

**More Like These** on a group finds images like all of its images together, and what you add joins that group.

**Library** keeps groups of images, prompts, sketches and results you saved with the bookmark, so you can drag them into any project. **Sketch** adds a drawing to the canvas that the result follows loosely or closely. You can also draw on a finished image to show where it should change.

Under a finished image, **Use These Inputs** puts the canvas back as it was when the image was made, and **Make Another** runs the same request once more. **Export All** saves every finished image of the project as one zip.

Images cost money on your own key. The Generate bar shows this month's spending, and the app stops at the monthly limit in Settings ($20 to start). Results are kept in `data/` even if you close the page.

**Backup** in Settings saves every project, result and Library item in one zip, without your keys. Adding from a backup brings back what is missing and never replaces what is there.

Museums are free to search. Pinterest, Google Images, Instagram and Behance each use one search from the SerpApi quota every time. Repeats in the same session are free. When SerpApi has no key or no searches left, Serper answers instead, for 4 credits per site. The page shows how many are left.

## Image test

`npm run image-test` checks whether references steer the result. It takes the prompt and images ticked in your newest project, makes 6 images with the references and 6 without, and saves a page that shows them side by side in `data/image-test/`. It uses Nano Banana, or `npm run image-test -- openai` for GPT Image. It shows the cost, asks before spending anything, and stops itself at $2.

## Where things are

- `web/`: the app's pages. `web/src/project.js` holds every change to a project.
- `web/demo/`: stands in for the server in the demo. `npm run demo` builds it into `dist-demo/`.
- `src/server.js`: the small local server. Keys stay here and never reach the page.
- `src/search/`: search services.
- `src/runs.js`: makes images, keeps their recipes and enforces the monthly limit.
- `src/models/`: image models.
- `src/backup.js`: one file with everything, and back.
- `src/library.js`: what you saved for other projects, in `data/library.json`.

## Search by image

This finds the same picture elsewhere, and is only on the earlier test page: http://localhost:4317/search-test. More Like This in the app works differently, see `src/similar`.

Choose "Add image", drop a file on the page, or paste one. The page shrinks it to fit SerpApi's 500 KB limit, and the server uploads it to SerpApi for a Google Lens search, so don't use it for private work. Words are optional. Each new search uses one from the quota.

Lens can't be limited to one site. With a site chosen, the app adds the site's name to the search and shows only results from it. To swap the service, change `imageSearch` in `src/search/index.js`.

## Museums

The Met, Rijksmuseum, Art Institute of Chicago, Cleveland Museum of Art, Wellcome Collection, V&A, Minneapolis Institute of Art, Princeton University Art Museum and Digital Commonwealth (Boston libraries) work without a key. The Smithsonian's art and design collections and Europeana (European museums) each need a free key. All are free. "All museums" searches them together and mixes the results.

The others return only images marked free to reuse, except Princeton, which doesn't say which works are still in copyright, and the V&A. The V&A allows personal, non-commercial use only, and its content can't be stored for more than four weeks, so take it out before selling the app.

## Swap or add a search service

The app only calls `searchImages()` in `src/search/index.js` and only sees one result shape.

- **Change the default:** set `SEARCH_PROVIDER` in `.env`.
- **Add a service:** write `src/search/providers/<name>.js` with the same exports as the others, then add it to the list in `src/search/index.js`. A service with `kind = 'museum'` is included in "All museums".

## Test

`npm test` uses made-up responses, so it never spends a search.

## Fonts and images

Gloock and Familjen Grotesk are used under the SIL Open Font License (`web/src/familjen-LICENSE.txt`). The museum images in the demo are in the public domain or CC0, and its results were made with Nano Banana.
