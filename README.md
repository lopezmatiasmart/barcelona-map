# Map of Barcelona

The site has two tools, chosen at the top right: **Haddock scout** and **Solar scan**. Add `#solar` to the address to open Solar scan directly.

# Where should we sell haddock?

Pick a point and a radius on a map of Barcelona. The site finds the restaurants there and Claude scores each one from 0 to 100 on how well it fits [haddock](https://haddock.app), with short reasons. This is an independent demo, not made by haddock.

## How it works

- **The website** (this folder) is plain HTML, CSS and JavaScript on GitHub Pages, with no build step.
- **The Worker** (`worker/`) is a small server on Cloudflare. It holds the two private keys, gets up to 20 restaurants from Google Places, and asks Claude Haiku to score them.
- **The definition of a good fit** is in `worker/src/fit.js`. Edit that text to change the scoring.

While `WORKER_URL` in `config.js` is empty, the site shows invented example restaurants.

Google's terms for customers billed in Europe don't allow its restaurant details on or next to a map, so the results replace the map instead of sitting beside it.

## Connect the live search

Never put a key in this repository, because it is public.

1. **Google:** open the [Maps Demo Key page](https://developers.google.com/maps/demo-key), sign in, click **Get a Demo Key** and copy the key. It needs no payment card, and stops for the day when its limit is reached. It is meant for testing only. For lasting public use, create a normal key with billing, restrict it to **Places API (New)** and set a daily quota.
2. **Claude:** in the [Claude Console](https://platform.claude.com), add a small amount of credit, set a monthly spend limit, then create an API key and copy it.
3. **Cloudflare:** in the [dashboard](https://dash.cloudflare.com), go to **Workers & Pages**, **Create application**, **GitHub**, and choose this repository. Keep the name `barcelona-map`, the root directory `/` and the deploy command `npx wrangler deploy`, and deploy. The settings are in `wrangler.jsonc`.
4. In that Worker, open **Settings**, then **Variables and Secrets**. Add two entries of type **Secret**: `GOOGLE_PLACES_API_KEY` and `ANTHROPIC_API_KEY`.
5. Copy the Worker's `workers.dev` address into `WORKER_URL` in `config.js`.

The Worker only answers this website and allows about 10 searches a minute. That slows misuse but doesn't rule it out, so keep the spend limits on.

# Which rooftops have solar panels?

Draw an area of up to 1 km by 1 km. The site looks at aerial photos of it and outlines what looks like solar panels. Then it lists the addresses of the buildings where it found none, as potential customers, with the biggest first. The list can be downloaded as a spreadsheet file (CSV). It needs no key or account, because everything runs in the visitor's browser.

- **Photos** come from the Institut Cartogràfic i Geològic de Catalunya, at 25 cm per pixel. The layer and year are at the top of `map.js`.
- **The model** (`models/solar-panels.onnx`) marks solar panels pixel by pixel. It is an unchanged SegFormer-B0 by Gabriel Kasmi, trained on French aerial photos, converted to run in a browser. `solar-worker.js` runs it in the background.
- **Buildings** come from OpenStreetMap. `solar-shapes.js` groups the marked pixels, drops groups that are small or not on a building, and matches the rest to buildings.
- **Addresses** come from the city's open data, saved in `data/addresses.json`. Each one goes to the building it is on, or the nearest within 15 m. Run `python3 tools/update-addresses.py` to refresh them. The city's file was last updated in November 2024.

**How good is it?** This is a first version with nothing trained on Barcelona. Checking 79 detections of at least 8 m² by eye in Gràcia, Eixample and Poblenou, about half were clearly panels. Most of the rest were skylights and glass roofs. Panels it misses weren't measured, so read the percentage as a rough guess. The list has the same limits: it can include buildings whose panels were missed, and leave out buildings whose skylight was mistaken for panels.

# Development

## Work on it locally

    python3 -m http.server 8000        # the website, at http://localhost:8000
    npm install && npm test            # the tests

To run the Worker itself, put both keys and `ALLOWED_ORIGIN=http://localhost:8000` in `.dev.vars` (ignored by git) and run `npm run dev`.

Browsers keep old copies of files for a few minutes. When you change a `.css` or `.js` file, raise the `?v=` number wherever that file is loaded.

## Credits

The map uses [MapLibre](https://maplibre.org) (included in `vendor/`) and free map data from [OpenFreeMap](https://openfreemap.org), based on [OpenStreetMap](https://www.openstreetmap.org/copyright). Its colors are at the top of `map-style.js`.

The aerial photos are © [Institut Cartogràfic i Geològic de Catalunya](https://www.icgc.cat), CC BY 4.0. The solar panel model is by [Gabriel Kasmi](https://huggingface.co/gabrielkasmi/bdappv-models/tree/main/segformer-b0), CC BY 4.0, converted to ONNX. Its SegFormer design comes from NVIDIA, whose own release is for non-commercial use, so check the terms before using it in a business. It runs on [ONNX Runtime](https://onnxruntime.ai) (MIT, included in `vendor/`).

The addresses are from [Open Data BCN](https://opendata-ajuntament.barcelona.cat/data/en/dataset/taula-direle), Ajuntament de Barcelona, CC BY 4.0.
