import * as maplibregl from "./vendor/maplibre/maplibre-gl.mjs";
import { mapStyle } from "./map-style.js?v=2";

// South-west and north-east corners of the city of Barcelona, as [longitude, latitude].
const BARCELONA = [
  [2.07, 41.32],
  [2.229, 41.468],
];
const CLAY = "#d97757";
const EMPTY = { type: "FeatureCollection", features: [] };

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

export function createMap(onPick) {
  const map = new maplibregl.Map({
    container: "map",
    style: {
      ...mapStyle,
      sources: { ...mapStyle.sources, area: { type: "geojson", data: EMPTY } },
      layers: [
        ...mapStyle.layers,
        { id: "area-fill", type: "fill", source: "area", paint: { "fill-color": CLAY, "fill-opacity": 0.16 } },
        { id: "area-edge", type: "line", source: "area", paint: { "line-color": CLAY, "line-width": 2.5 } },
        {
          id: "area-centre", type: "circle", source: "area", filter: ["==", ["geometry-type"], "Point"],
          paint: { "circle-color": CLAY, "circle-radius": 6, "circle-stroke-color": "#fff", "circle-stroke-width": 2 },
        },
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

  return {
    showArea(point, radius) {
      map.getSource("area")?.setData(circleAround(point, radius));
    },
    zoomToArea(point, radius) {
      const [area] = circleAround(point, radius).features;
      const bounds = new maplibregl.LngLatBounds();
      area.geometry.coordinates[0].forEach((corner) => bounds.extend(corner));
      map.fitBounds(bounds, { padding: 60, maxZoom: 16, duration: 600 });
    },
  };
}
