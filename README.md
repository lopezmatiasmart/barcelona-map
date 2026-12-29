# Map of Barcelona

A web page with an interactive map of Barcelona. It is plain HTML, CSS and JavaScript, with no build step.

To run it locally, start a web server in this folder and open http://localhost:8000:

    python3 -m http.server 8000

The map uses [MapLibre](https://maplibre.org) (included in `vendor/`) and free map data from [OpenFreeMap](https://openfreemap.org), based on [OpenStreetMap](https://www.openstreetmap.org/copyright). To change the map colors, edit the list at the top of `map-style.js`.

Browsers keep old copies of files for a few minutes. When you change `style.css`, `map.js` or `map-style.js`, raise the `?v=` numbers in `index.html` and `map.js` so visitors get the new version right away.
