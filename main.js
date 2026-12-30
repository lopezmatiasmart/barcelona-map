import { createMap } from "./map.js?v=5";
import { WORKER_URL } from "./config.js?v=4";
import { showResults } from "./results.js?v=3";
import { describeScan, scanArea } from "./solar.js?v=2";
import { showProspects } from "./prospects.js?v=1";
import { boxSize } from "./solar-shapes.js?v=2";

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
    intro: "Draw an area of Barcelona to find the buildings with and without solar panels.",
    footer: "An experiment. The results are a first estimate, not a survey.",
    button: "Scan for solar panels",
    run: runSolarScan,
  },
};

let map;
let point = null;
let mode = "haddock";
let box = null; // The area drawn for a solar scan.
let stopDrawing = null; // Set while the person can draw.

const LONGEST = 1000; // Metres along one side of a drawn area.
const SHORTEST = 50;
const USUAL = 400; // The size of an area made with a click instead of a drag.

const radius = () => Number($("radius").value);
const distance = (metres) => (metres < 1000 ? `${metres} m` : `${metres / 1000} km`);

function pick({ lng, lat }) {
  if (mode !== "haddock") return;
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

const describeBox = () => boxSize(box).map((metres) => Math.round(metres / 10) * 10).join(" × ") + " m";

function draw() {
  stopDrawing?.();
  $("find").disabled = true;
  $("draw").textContent = "Cancel";
  $("map").classList.add("drawing");
  $("status").textContent = "Drag on the map to draw a square, up to 1 km wide.";
  const before = box;
  const end = () => {
    stopDrawing = null;
    $("map").classList.remove("drawing");
    $("draw").textContent = box ? "Draw again" : "Draw an area";
    $("find").disabled = !box;
    $("status").textContent = box ? `Your area is ${describeBox()}.` : "Move the map to a neighbourhood, then draw an area.";
    map.showBox(box);
  };
  const stop = map.drawBox({
    longest: LONGEST,
    usual: USUAL,
    onChange(next) {
      box = next;
      map.showBox(box);
      $("status").textContent = describeBox();
    },
    onDone(next) {
      const lng = (next.west + next.east) / 2;
      const lat = (next.south + next.north) / 2;
      const outside = lat < LIMITS.south || lat > LIMITS.north || lng < LIMITS.west || lng > LIMITS.east;
      const small = Math.min(...boxSize(next)) < SHORTEST;
      box = outside || small ? before : next;
      end();
      if (outside) $("status").textContent = "Please draw an area in Barcelona.";
      else if (small) $("status").textContent = `That area is too small. Make each side at least ${SHORTEST} m.`;
      else map.zoomToBox(box);
    },
  });
  stopDrawing = () => {
    stop();
    box = before;
    end();
  };
}

async function runSolarScan() {
  $("draw").disabled = true;
  try {
    const scan = await scanArea(map, box, (text) => { $("status").textContent = text; });
    const { title, detail } = describeScan(scan, describeBox());
    $("solar-title").textContent = title;
    $("solar-detail").textContent = detail;
    $("photo").checked = true;
    $("search").hidden = true;
    $("solar-results").hidden = false;
    showProspects(scan.buildings, (building) => {
      map.showBuilding(building.outline);
      $("map").scrollIntoView({ block: "center", behavior: "smooth" });
    });
    $("solar-title").focus({ preventScroll: true });
  } catch (error) {
    clearScan();
    throw error;
  } finally {
    $("draw").disabled = false;
  }
}

function clearScan() {
  map?.showPanels([]);
  map?.showBuilding(null);
  map?.showPhoto(false);
  $("solar-results").hidden = true;
  $("prospects").hidden = true;
  $("search").hidden = false;
}

function setMode(next) {
  stopDrawing?.();
  mode = next;
  const { title, intro, footer, button, radius: range } = MODES[mode];
  const solar = mode === "solar";
  document.title = title;
  $("title").textContent = title;
  $("intro").textContent = intro;
  $("footer").textContent = footer;
  $("find").textContent = button;
  if (range) Object.assign($("radius"), range);
  $("radius-text").textContent = distance(radius());
  for (const id of ["radius", "radius-label"]) $(id).hidden = solar;
  $("draw").hidden = !solar;
  $("search").classList.toggle("solar", solar);
  document.querySelector(`#modes [value="${mode}"]`).checked = true;

  clearScan();
  $("results").hidden = true;
  $("picker").hidden = false;
  $("find").disabled = solar ? !box : !point;
  if (solar) {
    $("draw").textContent = box ? "Draw again" : "Draw an area";
    $("status").textContent = box ? `Your area is ${describeBox()}.` : "Move the map to a neighbourhood, then draw an area.";
    map?.showBox(box);
    if (box) map?.zoomToBox(box);
  } else if (point) {
    $("status").textContent = "Adjust the radius, or click somewhere else to move the circle.";
    map.showArea(point, radius());
    map.zoomToArea(point, radius());
  } else {
    $("status").textContent = "Click the map to choose a point.";
    map?.showBox(null);
  }
}

$("draw").addEventListener("click", () => (stopDrawing ? stopDrawing() : draw()));

$("search").addEventListener("submit", async (event) => {
  event.preventDefault();
  if ($("find").disabled) return;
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
  clearScan();
  map.zoomToBox(box);
  $("status").textContent = "Move the map if you like, then draw another area.";
  $("draw").focus();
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
  $("draw").disabled = true;
}

setMode(location.hash === "#solar" ? "solar" : "haddock");
