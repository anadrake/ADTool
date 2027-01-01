# AD Tool

Find references, collect them on a canvas and make images from them. Use it online, or run it on your own computer.

**[Open it online](https://anadrake.github.io/ADTool/)**. It searches museums and film archives live. To make images and videos, add your own key in Settings. There is no server: keys, projects and pictures are kept only in your browser, and each key goes only to the service it belongs to.

This version searches museums, and two film archives for videos (the Internet Archive and Wikimedia Commons). It shows only works that are marked public domain or CC0. Pinterest, Google Images, Instagram and Behance are greyed out online. In a copy on your own computer you can [turn them on](#turn-on-google-image-search) with your own search key. You can add images and videos from your own computer, and you make new ones with your own key.

## Online or on your computer

Both are the same app. Online, a few things work differently because everything happens in the page:

- Clearing your browser's data also clears your projects and keys. Save a backup in Settings now and then.
- Images and videos are only finished while the page is open, and it works in one tab at a time.
- The Smithsonian isn't available, because it doesn't accept keys from a page.
- More Like This shows what the museums return without sorting it by look.
- Some museums let a page show their pictures but not read them. For those, the image model gets the picture's web address instead.
- A film from the Internet Archive loads from its start before a few seconds of it can be a moving reference, so that takes up to a minute. If the part you chose lies too far in, the model gets a still picture.

Anyone who can use your browser profile can use the keys you save there, so don't add them on a shared computer. A key with a spending limit is safest.

## Set it up on your computer

Needs [Node](https://nodejs.org) 22 or newer.

1. [Download the code](https://github.com/anadrake/ADTool/archive/refs/heads/main.zip) and unzip it, or run `git clone -b main https://github.com/anadrake/ADTool.git`.
2. Open a terminal in its folder. Run `npm install`, then `npm start`.
3. Open http://localhost:4317.
4. Open Settings (top right) and add your own keys.

| Key | What it is for | Cost |
| --- | --- | --- |
| Nano Banana (Google) or GPT Image (OpenAI) | Making images. Nano Banana also writes the search words for More Like This | Paid per image |
| OpenRouter | Four more image models with one key: Muse Image 2, FLUX 3.1, Qwen Image 3 and Seedream 5.5 | Paid per image, about 1 to 5 cents at 1K and 2K |
| Smithsonian, Europeana | Two more museum collections | Free |

Every key is optional. Without any, you can still search the other museums, add your own images and arrange them on the canvas. Keys are saved in a file called `.env` on your computer, which git ignores, and go only to the service they belong to. You can also fill in that file by hand: copy `.env.example`.

On a Mac you can double-click `Start AD Tool.command` instead of step 2. It closes a copy that is still running, builds the newest version and opens the page.

The first start adds four sample projects made with museum images. Delete them whenever you like, they don't come back.

Projects save themselves to `data/`, which git ignores along with `.env`.

## Turn on Google image search

A copy on your own computer can also search Google Images, Pinterest, Instagram and Behance. You need one setting and your own key from a search service. The online version can't do this.

1. Set up the app as described above, and stop it if it is running (Control + C in its terminal).
2. In the app's folder, run this once. It adds the line `WEB_SEARCH=on` to the file `.env`:

   ```
   node -e "fs.appendFileSync('.env', 'WEB_SEARCH=on\n')"
   ```

3. Get a key from one of these. Both have a free plan:

   | Service | Free (December 2026) | What it turns on |
   | --- | --- | --- |
   | [Serper](https://serper.dev/api-keys) | 2,500 credits once. A search uses 4 for each web source | Image search in words. With a Google key as well, More Like This from the web |
   | [SerpApi](https://serpapi.com/manage-api-key) | 250 searches a month. A search uses 1 for each web source | Image search in words, search by image, and videos from the web |

   One is enough to start. With both, SerpApi goes first and Serper steps in when its searches run out.
4. Run `npm start` and open http://localhost:4317. In Settings (top right), press **Add Key** next to the service and paste your key.
5. Search for something. Above the results, open the menu that says **Museums, Pinterest** and choose **Google Images**.

In the Mac app, quit it, run the line below, open it again and add your key in its Settings:

```
echo "WEB_SEARCH=on" >> ~/Library/"Application Support"/"AD Tool"/.env
```

To go back to museums only, remove the `WEB_SEARCH=on` line from `.env` and start the app again.

Pictures from the web usually belong to someone, and the app can't tell you which are free to use. Open a picture's page and check before you publish or sell something made with it. Your key is also bound by the search service's own terms.

## As a Mac app

`npm install`, then `npm run mac` builds **AD Tool.app** and puts it in Applications: its own window, no Terminal and nothing to start first. It is made for the Mac it is built on.

- It keeps its own projects and keys in `~/Library/Application Support/AD Tool`. The first build copies what the browser version has there, and leaves the originals alone. From then on the two are separate. To carry work across, use **Backup** in Settings.
- To update it, get the newest code, quit AD Tool and run `npm run mac` again. Projects and keys stay.
- To change the icon, replace `desktop/icon.png` (1024 x 1024, with the empty edge Mac icons have) and run it again.

## What works so far

Start screen (a prompt with your own images, a search in words or by an image you drop on it, or an empty canvas), searches, canvas, generating, editing, and connecting services under Settings. Everything on the canvas is used: press Generate, and ask for changes in words under a finished image. **More Like This** on a search image finds museum works in the same style: Google writes search words for the image, on your Nano Banana key, and this computer sorts what the museums return by look. The first use downloads about 120 MB into `data/models`.

Under **Fun** in Settings you can choose another start page, **Big Letters**. Huge letters with a video inside them say what you type.

## Pinterest in the Library

The Library has a Pinterest tab in the version that runs on your own computer. Connect your account there to see all your boards and pins, and click or drag pins onto the canvas. You need a Pinterest business account and your own Pinterest app from developers.pinterest.com, with `http://localhost:4318/` as its redirect link. The app ID, secret key and sign-in stay on your computer in `data/pinterest.json`, and are not in backups. Boards and pins are asked for each time and not kept, except the pins you put on a canvas.

**More Like These** on a group finds images like all of its images together, and what you add joins that group.

**Color palettes** have a search of their own: the drop next to Images and Videos in the Search panel. Type a color, a mood or a thing (olive, calm, dusk), or press a color dot. It looks through the 348 combinations of Sanzo Wada's *Dictionary of Color Combinations* on your own computer, so it is free and needs no key. Click one or drag it onto the canvas. The colors come from [mattdesl/dictionary-of-colour-combinations](https://github.com/mattdesl/dictionary-of-colour-combinations) (MIT, `web/src/wada/LICENSE.txt`). The words it knows are at the top of `web/src/palettes.js`, where you can add more.

**Library** keeps groups of images, prompts, palettes, sketches and results you saved with the bookmark, so you can drag them into any project. **Color** adds a palette of up to 8 colors, picked by hand, typed as codes or taken from the Library. The image model is told to use only those colors. **Sketch** adds a drawing to the canvas that the result follows loosely or closely. You can also draw on a finished image to show where it should change.

Under a finished image, **Use These Inputs** puts the canvas back as it was when the image was made, and **Make Another** runs the same request once more. **Upscale** makes it larger and sharper, up to 4K, and leaves the picture as it is. That happens on your own computer with [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN), so it is free. **Export All** saves every finished image of the project as one zip.

**Video**: the menu at the top right of the canvas switches a project between Output Image and Output Video. Everything else stays the same. Videos in a search play while you point at them, and videos on the canvas can be references, also only for their motion. Gemini Omni sees 3 seconds of up to 3 videos (1 when the result is longer than 10 seconds). Open a video on the canvas and press **Use From Here** to choose which seconds. Other models get a still picture. It runs on the same Google key as Nano Banana, at about 7 cents a second in 720p. Without web search, videos come from the Internet Archive and Wikimedia Commons, and only ones marked public domain or CC0. Drag along the frames under a finished video to look through it. What you write, draw or add on a finished image or video is kept with the project. Images added there go along as references; a video added there counts as a still picture, because Google takes no second video for a change.

Images cost money on your own key. The Generate bar shows what is left at the service, for images and videos together. OpenRouter reports it when the key allows that. Google and OpenAI don't share it with apps, so type it in once under Settings, and again after a top-up. The app counts down from there with its own prices, so it is an estimate, and it never stops you: the service does that when the credit is gone. Then the app says so and links to the page where you can add more. Results are kept in `data/` even if you close the page.

**Backup** in Settings saves every project, result and Library item in one zip, without your keys. Adding from a backup brings back what is missing and never replaces what is there.

## Image test

`npm run image-test` checks whether references steer the result. It takes the prompt and images ticked in your newest project, makes 6 images with the references and 6 without, and saves a page that shows them side by side in `data/image-test/`. It uses Nano Banana, or `npm run image-test -- openai` for GPT Image. It shows the cost, asks before spending anything, and stops itself at $2.

## Where things are

- `web/`: the app's pages. `web/src/project.js` holds every change to a project.
- `web/demo/`: what the online version needs instead of a server. `ask.js` runs the app's own code in the page, and `node.js` stands in for the parts of Node it uses. `npm run demo` builds it into `dist-demo/`.
- `src/server.js`: the small local server. Keys stay here and never reach the page.
- `src/site.js`: the page, its files and pictures, for the server and the Mac app.
- `desktop/`: the Mac app. `main.js` is its window, `build.js` makes and installs it.
- `src/app.js`: answers everything the page asks for, on the server and online.
- `src/search/`: search services.
- `src/runs.js`: makes images, keeps their recipes and counts what is spent and left.
- `src/models/`: image models.
- `src/backup.js`: one file with everything, and back.
- `src/library.js`: what you saved for other projects, in `data/library.json`.

## Museums

The Met, the National Gallery of Art in Washington, the Rijksmuseum, the Library of Congress, the Art Institute of Chicago, the Cleveland Museum of Art, the Wellcome Collection and the Minneapolis Institute of Art work without a key. The Smithsonian's art and design collections and Europeana (European museums) each need a free key. They are searched together and the results are mixed.

Every result has to be public domain or CC0, or the app leaves it out. The museums mark that themselves. The Library of Congress doesn't, so the app only takes its government posters from the 1930s and prints dated more than 95 years ago, which are out of copyright in the United States. The code also holds the V&A (personal use only), Princeton (doesn't say what is still in copyright), Digital Commonwealth ("no known restrictions") and Japan's national museums (every use needs the credit "ColBase"), which this version doesn't search.

The National Gallery of Art has no search service. It publishes its catalog as CC0 files, and `scripts/build-nga-index.py` turned those into the list of 63,882 works in `src/search/catalogs/`, so that one is searched on your own computer.

Museums can make mistakes, so check a work's page before you use it commercially.

## Swap or add a search service

The app only calls `searchImages()` in `src/search/index.js` and only sees one result shape.

- **Add a service:** write `src/search/providers/<name>.js` with the same exports as the others, then add it to the list in `src/search/index.js`. A service with `kind = 'museum'` is searched along with the other museums. Its results only show if their `license` is `Public domain` or `CC0`.

## Test

`npm test` uses made-up responses, so it never spends a search.

## Fonts and images

Gloock, Familjen Grotesk and Anton are used under the SIL Open Font License (`web/src/familjen-LICENSE.txt`, `web/src/letters/anton-LICENSE.txt`). The video inside the big letters is the author's own. The museum images in the sample projects are in the public domain or CC0, and the sample results were made with Nano Banana.
