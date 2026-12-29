import { createMap } from "./map.js?v=4";
import { WORKER_URL } from "./config.js?v=4";
import { showResults } from "./results.js?v=3";
import { describeScan, scanArea } from "./solar.js?v=1";

const $ = (id) => document.getElementById(id);
const LIMITS = { south: 41.3, north: 41.48, west: 2.04, east: 2.24 };

const MODES = {
  haddock: {
    title: "Where should we sell haddock?",
    intro: "Pick an area of Barcelona to see which restaurants fit best.",
    footer: "An independent demo, not made by haddock.",
    button: "Find restaurants",
    radius: { min: 300, max: 2000, step: 100, value: 300 },
    run: runFinder,
  },
  solar: {
    title: "Which rooftops have solar panels?",
    intro: "Pick an area of Barcelona to look for solar panels in aerial photos.",
    footer: "An experiment. The results are a first estimate, not a survey.",
    button: "Scan for solar panels",
    radius: { min: 100, max: 500, step: 50, value: 200 },
    run: runSolarScan,
  },
};

let map;
let point = null;
let mode = "haddock";
let locked = false; // While a solar scan runs or its results show, clicks don't move the circle.

const radius = () => Number($("radius").value);
const distance = (metres) => (metres < 1000 ? `${metres} m` : `${metres / 1000} km`);

function pick({ lng, lat }) {
  if (locked) return;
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
  if (!response.ok) throw new Error(data.error, { cause: "shown" });
  return data.restaurants;
}

$("radius").addEventListener("input", () => {
  $("radius-text").textContent = distance(radius());
  if (point) map.showArea(point, radius());
});
$("radius").addEventListener("change", () => {
  if (point) map.zoomToArea(point, radius());
});

async function runFinder() {
  $("map").inert = true;
  $("status").textContent = "Finding restaurants and scoring each one. This takes about 15 seconds…";
  try {
    const restaurants = await findRestaurants();
    showResults(restaurants, { area: distance(radius()), isExample: !WORKER_URL });
    $("picker").hidden = true;
    $("results").hidden = false;
    $("results-title").focus();
    window.scrollTo(0, 0);
    $("status").textContent = "Click the map to choose another point.";
  } finally {
    $("map").inert = false;
  }
}

async function runSolarScan() {
  locked = true;
  try {
    const scan = await scanArea(map, point, radius(), (text) => { $("status").textContent = text; });
    const { title, detail } = describeScan(scan, distance(radius()));
    $("solar-title").textContent = title;
    $("solar-detail").textContent = detail;
    $("photo").checked = true;
    $("search").hidden = true;
    $("solar-results").hidden = false;
    $("solar-title").focus();
  } catch (error) {
    clearSolar();
    throw error;
  }
}

function clearSolar() {
  locked = false;
  map?.showPanels([]);
  map?.showPhoto(false);
  $("solar-results").hidden = true;
  $("search").hidden = false;
}

function setMode(next) {
  mode = next;
  const { title, intro, footer, button, radius: range } = MODES[mode];
  document.title = title;
  $("title").textContent = title;
  $("intro").textContent = intro;
  $("footer").textContent = footer;
  $("find").textContent = button;
  Object.assign($("radius"), range);
  $("radius-text").textContent = distance(radius());
  document.querySelector(`#modes [value="${mode}"]`).checked = true;

  clearSolar();
  $("results").hidden = true;
  $("picker").hidden = false;
  $("status").textContent = point ? "Adjust the radius, or click somewhere else to move the circle." : "Click the map to choose a point.";
  if (point) {
    map.showArea(point, radius());
    map.zoomToArea(point, radius());
  }
}

$("search").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("search").inert = true;
  $("modes").disabled = true;
  $("find").classList.add("busy");
  try {
    await MODES[mode].run();
  } catch (error) {
    console.error(error);
    $("status").textContent =
      error.cause === "shown" ? error.message : "The search didn't work. Please try again in a moment.";
  } finally {
    $("search").inert = false;
    $("modes").disabled = false;
    $("find").classList.remove("busy");
  }
});

$("modes").addEventListener("change", (event) => {
  // Keeps the tool in the address, so a link can open Solar scan directly.
  history.replaceState(null, "", event.target.value === "solar" ? "#solar" : location.pathname + location.search);
  setMode(event.target.value);
});

$("photo").addEventListener("change", () => map.showPhoto($("photo").checked));
$("rescan").addEventListener("click", () => {
  clearSolar();
  $("status").textContent = "Click the map to choose another point.";
  $("radius").focus();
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

setMode(location.hash === "#solar" ? "solar" : "haddock");
