import { createMap } from "./map.js?v=3";
import { WORKER_URL } from "./config.js?v=4";
import { showResults } from "./results.js?v=3";

const $ = (id) => document.getElementById(id);
const LIMITS = { south: 41.3, north: 41.48, west: 2.04, east: 2.24 };

let map;
let point = null;

const radius = () => Number($("radius").value);
const distance = (metres) => (metres < 1000 ? `${metres} m` : `${metres / 1000} km`);

function pick({ lng, lat }) {
  if (lat < LIMITS.south || lat > LIMITS.north || lng < LIMITS.west || lng > LIMITS.east) {
    $("status").textContent = "Please pick a point in Barcelona.";
    return;
  }
  point = { lng, lat };
  $("find").disabled = false;
  $("status").textContent = "Adjust the radius, or click somewhere else to move the circle.";
  map.showArea(point, radius());
  map.zoomToArea(point, radius());
}

async function findRestaurants() {
  if (!WORKER_URL) {
    const { EXAMPLE_RESTAURANTS } = await import("./example-data.js?v=3");
    return EXAMPLE_RESTAURANTS;
  }
  const response = await fetch(WORKER_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lat: point.lat, lng: point.lng, radius: radius() }),
    signal: AbortSignal.timeout(75_000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error, { cause: "worker" });
  return data.restaurants;
}

$("radius").addEventListener("input", () => {
  $("radius-text").textContent = distance(radius());
  if (point) map.showArea(point, radius());
});
$("radius").addEventListener("change", () => {
  if (point) map.zoomToArea(point, radius());
});

$("search").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("search").inert = true;
  $("map").inert = true;
  $("find").classList.add("busy");
  $("status").textContent = "Finding restaurants and scoring each one. This takes about 15 seconds…";
  try {
    const restaurants = await findRestaurants();
    showResults(restaurants, { area: distance(radius()), isExample: !WORKER_URL });
    $("picker").hidden = true;
    $("results").hidden = false;
    $("results-title").focus();
    window.scrollTo(0, 0);
    $("status").textContent = "Click the map to choose another point.";
  } catch (error) {
    console.error(error);
    $("status").textContent =
      error.cause === "worker" ? error.message : "The search didn't work. Please try again in a moment.";
  } finally {
    $("search").inert = false;
    $("map").inert = false;
    $("find").classList.remove("busy");
  }
});

$("back").addEventListener("click", () => {
  $("results").hidden = true;
  $("picker").hidden = false;
  $("find").focus();
});

try {
  map = createMap(pick);
} catch (error) {
  // Very old browsers can't draw this kind of map.
  console.error(error);
  $("message").textContent = "This browser can't show the map. Please try a newer one.";
  $("message").hidden = false;
}
