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

## Work on it locally

    python3 -m http.server 8000        # the website, at http://localhost:8000
    npm install && npm test            # the Worker's tests

To run the Worker itself, put both keys and `ALLOWED_ORIGIN=http://localhost:8000` in `.dev.vars` (ignored by git) and run `npm run dev`.

Browsers keep old copies of files for a few minutes. When you change a `.css` or `.js` file, raise the `?v=` number wherever that file is loaded.

## Credits

The map uses [MapLibre](https://maplibre.org) (included in `vendor/`) and free map data from [OpenFreeMap](https://openfreemap.org), based on [OpenStreetMap](https://www.openstreetmap.org/copyright). Its colors are at the top of `map-style.js`.
