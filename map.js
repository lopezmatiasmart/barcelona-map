import * as maplibregl from "./vendor/maplibre/maplibre-gl.mjs";
import { boxAround, boxSize } from "./solar-shapes.js?v=2";
import { mapStyle } from "./map-style.js?v=2";

// South-west and north-east corners of the city of Barcelona, as [longitude, latitude].
const BARCELONA = [
  [2.07, 41.32],
  [2.229, 41.468],
];
const CLAY = "#d97757";
const PANEL = "#ffd21f"; // Bright yellow stands out on both roofs and streets.
const EMPTY = { type: "FeatureCollection", features: [] };

// Aerial photos of Catalonia, open data (CC BY 4.0) with no key.
export const PHOTOS = "https://geoserveis.icgc.cat/servei/catalunya/orto-territorial/wms";
// The 2026 photos ("ortofoto_color_provisional") are listed there too, but failed to load on 2026-12-29.
const PHOTO_LAYER = "ortofoto_color_2025";
export const PHOTO_YEAR = 2025;

// The address of one photo. The box is [west, south, east, north] in web map metres (EPSG:3857).
export const photoUrl = (box, size) =>
  `${PHOTOS}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${PHOTO_LAYER}&STYLES=&FORMAT=image/jpeg` +
  `&CRS=EPSG:3857&WIDTH=${size}&HEIGHT=${size}&BBOX=${box}`;

// A circle on the map, drawn as a 64-sided shape. The radius is in metres.
function circleAround({ lng, lat }, radius) {
  const latStep = radius / 111_320;
  const lngStep = latStep / Math.cos((lat * Math.PI) / 180);
  const ring = Array.from({ length: 65 }, (_, i) => {
    const angle = (i / 64) * 2 * Math.PI;
    return [lng + lngStep * Math.cos(angle), lat + latStep * Math.sin(angle)];
  });
  return {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } },
      { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [lng, lat] } },
    ],
  };
}

const boxRing = ({ west, south, east, north }) =>
  [[west, south], [east, south], [east, north], [west, north], [west, south]];
const shapes = (rings) => ({
  type: "FeatureCollection",
  features: rings.map((ring) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } })),
});

export function createMap(onPick) {
  const map = new maplibregl.Map({
    container: "map",
    style: {
      ...mapStyle,
      sources: {
        ...mapStyle.sources,
        photo: {
          type: "raster", tiles: [photoUrl("{bbox-epsg-3857}", 512)], tileSize: 256, minzoom: 12, maxzoom: 19,
          attribution: '© <a href="https://www.icgc.cat">Institut Cartogràfic i Geològic de Catalunya</a>',
        },
        area: { type: "geojson", data: EMPTY },
        panels: { type: "geojson", data: EMPTY },
        chosen: { type: "geojson", data: EMPTY },
      },
      layers: [
        ...mapStyle.layers,
        { id: "photo", type: "raster", source: "photo", layout: { visibility: "none" } },
        { id: "area-fill", type: "fill", source: "area", paint: { "fill-color": CLAY, "fill-opacity": 0.16 } },
        { id: "area-edge", type: "line", source: "area", paint: { "line-color": CLAY, "line-width": 2.5 } },
        {
          id: "area-centre", type: "circle", source: "area", filter: ["==", ["geometry-type"], "Point"],
          paint: { "circle-color": CLAY, "circle-radius": 6, "circle-stroke-color": "#fff", "circle-stroke-width": 2 },
        },
        { id: "chosen-casing", type: "line", source: "chosen", paint: { "line-color": "#fff", "line-width": 7 } },
        { id: "chosen-edge", type: "line", source: "chosen", paint: { "line-color": CLAY, "line-width": 4 } },
        { id: "panel-fill", type: "fill", source: "panels", paint: { "fill-color": PANEL, "fill-opacity": 0.2 } },
        { id: "panel-casing", type: "line", source: "panels", paint: { "line-color": "#3d3a34", "line-width": ["interpolate", ["linear"], ["zoom"], 15, 3, 18, 5] } },
        { id: "panel-edge", type: "line", source: "panels", paint: { "line-color": PANEL, "line-width": ["interpolate", ["linear"], ["zoom"], 15, 1.5, 18, 2.5] } },
      ],
    },
    bounds: BARCELONA,
    maxZoom: 19,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");

  map.on("click", (event) => onPick(event.lngLat));
  map.getCanvas().addEventListener("keydown", (event) => {
    if (event.key === "Enter") onPick(map.getCenter());
  });

  const setVisible = (id, visible) => map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");

  return {
    showPhoto(visible) {
      if (!map.getLayer("photo")) return; // The map is still starting, and the photo starts hidden.
      setVisible("photo", visible);
      // Leaves the photo untinted, and the roof under the centre point visible.
      setVisible("area-fill", !visible);
      setVisible("area-centre", !visible);
    },
    // On small screens the credits cover much of the map, so they fold into the "i" button, as they do on a drag.
    foldCredits() {
      map.getContainer().querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show");
    },
    // Each panel is a ring of [longitude, latitude] corners.
    showPanels(rings) {
      map.getSource("panels")?.setData(shapes(rings));
    },
    // Outlines one building and moves to it, or clears the outline when there is no ring.
    showBuilding(ring) {
      map.getSource("chosen")?.setData(shapes(ring ? [ring] : []));
      if (!ring) return;
      const bounds = new maplibregl.LngLatBounds();
      ring.forEach((corner) => bounds.extend(corner));
      map.fitBounds(bounds, { padding: 80, maxZoom: 19, duration: 600 });
    },
    // The building outlines in view, from OpenStreetMap.
    async buildings() {
      if (!map.areTilesLoaded() || map.isMoving()) await map.once("idle");
      return map.querySourceFeatures("tiles", { sourceLayer: "building" });
    },
    showArea(point, radius) {
      map.getSource("area")?.setData(circleAround(point, radius));
    },
    zoomToArea(point, radius) {
      const [area] = circleAround(point, radius).features;
      const bounds = new maplibregl.LngLatBounds();
      area.geometry.coordinates[0].forEach((corner) => bounds.extend(corner));
      map.fitBounds(bounds, { padding: 60, maxZoom: 16, duration: 600 });
    },
    showBox(box) {
      map.getSource("area")?.setData(box ? shapes([boxRing(box)]) : EMPTY);
    },
    zoomToBox({ west, south, east, north }) {
      map.fitBounds([[west, south], [east, north]], { padding: 40, maxZoom: 18, duration: 600 });
    },
    // Lets the person drag out a box, no longer than `longest` metres on a side. A click or the
    // Enter key makes a box of `usual` metres instead. Returns a function that stops the drawing.
    drawBox({ longest, usual, onChange, onDone }) {
      const canvas = map.getCanvas();
      const stop = new AbortController();
      const gestures = [map.dragPan, map.touchZoomRotate, map.doubleClickZoom, map.boxZoom];
      const finish = () => {
        stop.abort();
        gestures.forEach((gesture) => gesture.enable());
        map.touchZoomRotate.disableRotation();
        canvas.style.touchAction = "";
      };
      gestures.forEach((gesture) => gesture.disable());
      canvas.style.touchAction = "none";

      const place = (event) => {
        const { left, top } = canvas.getBoundingClientRect();
        return map.unproject([event.clientX - left, event.clientY - top]);
      };
      const boxTo = (from, to) => {
        const [across, up] = boxSize({
          west: Math.min(from.lng, to.lng), east: Math.max(from.lng, to.lng),
          south: Math.min(from.lat, to.lat), north: Math.max(from.lat, to.lat),
        });
        const lng = from.lng + (to.lng - from.lng) * Math.min(1, longest / (across || 1));
        const lat = from.lat + (to.lat - from.lat) * Math.min(1, longest / (up || 1));
        return {
          west: Math.min(from.lng, lng), east: Math.max(from.lng, lng),
          south: Math.min(from.lat, lat), north: Math.max(from.lat, lat),
        };
      };

      let start = null;
      const on = (type, action) => canvas.addEventListener(type, action, { signal: stop.signal });
      on("pointerdown", (event) => {
        if (event.button !== 0 || start) return;
        canvas.setPointerCapture(event.pointerId);
        start = { id: event.pointerId, x: event.clientX, y: event.clientY, place: place(event) };
      });
      on("pointermove", (event) => {
        if (start?.id === event.pointerId) onChange(boxTo(start.place, place(event)));
      });
      on("pointerup", (event) => {
        if (start?.id !== event.pointerId) return;
        const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6;
        finish();
        onDone(moved ? boxTo(start.place, place(event)) : boxAround(start.place, usual));
      });
      on("pointercancel", () => { start = null; });
      on("keydown", (event) => {
        if (event.key !== "Enter") return;
        finish();
        onDone(boxAround(map.getCenter(), usual));
      });
      return finish;
    },
  };
}
