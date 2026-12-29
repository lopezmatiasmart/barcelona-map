import { PHOTO_YEAR, photoUrl } from "./map.js?v=4";
import { countBuildings, findRegions, makeGrid } from "./solar-shapes.js?v=1";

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

export async function scanArea(map, point, radius, report) {
  report("Getting ready. The first scan downloads about 30 MB…");
  map.zoomToArea(point, radius);
  map.showPhoto(true);
  map.foldCredits();
  const features = await map.buildings();

  const grid = makeGrid(point, radius);
  let done = 0;
  await lookAt(grid.photos, grid.photoSize, (photo, chances) => {
    grid.add(photo, chances);
    done += 1;
    report(`Looking for solar panels: ${done} of ${grid.photos.length} photos done…`);
  });

  const { panels, buildings, withPanels } = countBuildings(features, findRegions(grid), grid);
  map.showPanels(panels.map(({ outline }) => outline));
  return { panels: panels.length, buildings, withPanels };
}

export function describeScan({ panels, buildings, withPanels }, area) {
  const number = (n) => n.toLocaleString("en");
  const source = `Aerial photos from ${PHOTO_YEAR} © ICGC.`;
  if (!buildings) {
    return { title: `No buildings found within ${area}`, detail: "Pick a spot with more buildings and scan again." };
  }
  if (!panels) {
    return { title: `No solar panels found within ${area}`, detail: `${number(buildings)} buildings checked. ${source}` };
  }
  const share = ((100 * withPanels) / buildings).toFixed(1);
  const spots = `${number(panels)} ${panels === 1 ? "spot" : "spots"}`;
  return {
    title: `Possible solar panels on ${number(withPanels)} of ${number(buildings)} buildings (${share}%)`,
    detail: `${spots} within ${area}, outlined in yellow. ${source}`,
  };
}
