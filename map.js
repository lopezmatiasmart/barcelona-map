import * as maplibregl from "./vendor/maplibre/maplibre-gl.mjs";
import { mapStyle } from "./map-style.js?v=2";

// South-west and north-east corners of the city of Barcelona, as [longitude, latitude].
const BARCELONA = [
  [2.07, 41.32],
  [2.229, 41.468],
];

try {
  const map = new maplibregl.Map({
    container: "map",
    style: mapStyle,
    bounds: BARCELONA,
    maxZoom: 19,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
} catch (error) {
  // Very old browsers can't draw this kind of map.
  console.error(error);
  const message = document.getElementById("message");
  message.textContent = "This browser can't show the map. Please try a newer one.";
  message.hidden = false;
}
