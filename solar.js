import { PHOTO_YEAR, photoUrl } from "./map.js?v=5";
import {
  findRegions, makeBuildings, makeGrid, placeAddresses, placePanels, writeAddresses,
} from "./solar-shapes.js?v=2";

const PROBLEMS = {
  photo: "The aerial photos aren't available right now. Please try again in a moment.",
  model: "This browser couldn't run the detection model. Please try a newer one, or a computer.",
};

// Sends the photos to a few background workers and hands each answer to onAnswer.
function lookAt(photos, size, onAnswer) {
  const count = Math.min(photos.length, 4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
  const workers = Array.from({ length: count }, () =>
    new Worker(new URL("./solar-worker.js?v=1", import.meta.url), { type: "module" }));
  const waiting = [...photos];
  const work = workers.map((worker) => new Promise((resolve, reject) => {
    let photo;
    const next = () => {
      photo = waiting.shift();
      if (photo) worker.postMessage({ url: photoUrl(photo.box, size), size });
      else resolve();
    };
    worker.onmessage = ({ data }) => {
      if (data.failed) return reject(new Error(PROBLEMS[data.failed], { cause: "shown" }));
      onAnswer(photo, data.chances);
      next();
    };
    worker.onerror = () => reject(new Error(PROBLEMS.model, { cause: "shown" }));
    next();
  }));
  return Promise.all(work).finally(() => workers.forEach((worker) => worker.terminate()));
}

async function getAddresses() {
  const response = await fetch(new URL("./data/addresses.json?v=1", import.meta.url));
  if (!response.ok) throw new Error("The list of addresses didn't load. Please try again.", { cause: "shown" });
  return response.json();
}

export async function scanArea(map, box, report) {
  report("Getting ready. The first scan downloads about 30 MB…");
  map.showPanels([]);
  map.zoomToBox(box);
  map.showPhoto(true);
  map.foldCredits();
  const [features, streets] = await Promise.all([map.buildings(), getAddresses()]);

  const grid = makeGrid(box);
  let done = 0;
  await lookAt(grid.photos, grid.photoSize, (photo, chances) => {
    grid.add(photo, chances);
    done += 1;
    report(`Looking for solar panels: ${done} of ${grid.photos.length} photos done…`);
  });

  const buildings = makeBuildings(features, grid);
  const panels = placePanels(findRegions(grid), buildings, grid);
  placeAddresses(streets, buildings, grid);
  map.showPanels(panels);
  return {
    panels: panels.length,
    buildings: buildings.inArea.map(({ rings, middle, squareMetres, hasPanels, addresses }) => ({
      outline: rings[0].map(grid.toLngLat),
      middle: grid.toLngLat(middle),
      squareMetres: Math.round(squareMetres),
      hasPanels,
      address: writeAddresses(addresses),
    })),
  };
}

export function describeScan({ panels, buildings }, area) {
  const number = (n) => n.toLocaleString("en");
  const source = `Aerial photos from ${PHOTO_YEAR} © ICGC.`;
  const withPanels = buildings.filter(({ hasPanels }) => hasPanels).length;
  if (!buildings.length) {
    return { title: "No buildings found in this area", detail: "Draw an area with more buildings and scan again." };
  }
  if (!panels) {
    return { title: "No solar panels found in this area", detail: `${number(buildings.length)} buildings checked. ${source}` };
  }
  const share = ((100 * withPanels) / buildings.length).toFixed(1);
  const spots = `${number(panels)} ${panels === 1 ? "spot" : "spots"}`;
  return {
    title: `Possible solar panels on ${number(withPanels)} of ${number(buildings.length)} buildings (${share}%)`,
    detail: `${spots} in an area of ${area}, outlined in yellow. ${source}`,
  };
}
