import assert from "node:assert/strict";
import { test } from "node:test";
import {
  boxAround, boxSize, findRegions, makeBuildings, makeGrid, placeAddresses, placePanels, writeAddresses,
} from "../solar-shapes.js";

const box = boxAround({ lng: 2.16, lat: 41.4 }, 200);

function mark(grid, left, top, width, height, chance = 250) {
  for (let y = top; y < top + height; y++) grid.chances.fill(chance, y * grid.width + left, y * grid.width + left + width);
}
const outline = (grid, left, top, right, bottom) => ({
  geometry: {
    type: "Polygon",
    coordinates: [[[left, top], [right, top], [right, bottom], [left, bottom], [left, top]].map(grid.toLngLat)],
  },
});
const spot = (grid, x, y) => {
  const [lng, lat] = grid.toLngLat([x, y]);
  return [Math.round((lng - 2) * 1e5), Math.round((lat - 41) * 1e5)];
};

test("photos cover the whole area at 25 cm per pixel", () => {
  const wide = { ...box, east: box.east + 0.004 };
  assert.deepEqual(boxSize(box).map(Math.round), [200, 200]);
  const grid = makeGrid(wide);
  assert.ok(grid.width > grid.height);
  const reached = new Uint8Array(grid.width * grid.height);
  for (const { left, top } of grid.photos) {
    for (let y = top; y < top + grid.photoSize; y++) reached.fill(1, y * grid.width + left, y * grid.width + left + grid.photoSize);
  }
  assert.ok(reached.every(Boolean));
  const [left, top] = grid.toPixel([wide.west, wide.north]);
  const [right, bottom] = grid.toPixel([wide.east, wide.south]);
  assert.ok(left >= 0 && top >= 0 && right <= grid.width && bottom <= grid.height);
  assert.ok(Math.abs((right - left) * 0.25 - boxSize(wide)[0]) < 2);
});

test("tells buildings with panels from those without, and finds their addresses", () => {
  const grid = makeGrid(box);
  const x = grid.width / 2;
  const y = grid.height / 2;
  mark(grid, x, y, 20, 20); // On the first building.
  mark(grid, x + 30, y, 20, 20); // On the same building.
  mark(grid, x, y + 200, 20, 20); // On the street.
  mark(grid, x + 60, y + 60, 4, 4); // Too small.
  mark(grid, x - 60, y, 20, 20, 150); // Not sure enough.
  const home = outline(grid, x - 80, y - 80, x + 80, y + 80);
  const shed = outline(grid, x + 10, y + 10, x + 40, y + 40); // Part of the first building.
  const other = outline(grid, x - 200, y - 40, x - 100, y + 40);
  const outside = outline(grid, x + 500, y, x + 560, y + 40);

  const regions = findRegions(grid);
  assert.equal(regions.length, 3);
  const buildings = makeBuildings([home, home, shed, other, outside], grid);
  assert.equal(buildings.inArea.length, 2);
  assert.equal(placePanels(regions, buildings, grid).length, 2);
  placeAddresses({
    "Carrer A": [["12", ...spot(grid, x - 150, y)], ["2B", ...spot(grid, x - 150, y + 60)], ["99", ...spot(grid, x - 150, y + 300)]],
    "Carrer B": [["7", ...spot(grid, x, y - 90)]],
  }, buildings, grid);

  const [free, taken] = [...buildings.inArea].sort((a, b) => a.hasPanels - b.hasPanels);
  assert.equal(taken.hasPanels, true);
  assert.equal(writeAddresses(taken.addresses), "Carrer B 7");
  assert.equal(free.hasPanels, false);
  assert.equal(writeAddresses(free.addresses), "Carrer A 2B, 12");
  assert.equal(Math.round(free.squareMetres), 500);
});

test("outlines follow the panels", () => {
  const grid = makeGrid(box);
  const [x, y] = [grid.width / 2, grid.height / 2];
  mark(grid, x, y, 40, 20);
  const buildings = makeBuildings([outline(grid, x - 80, y - 80, x + 80, y + 80)], grid);
  const corners = placePanels(findRegions(grid), buildings, grid)[0].map(grid.toPixel);
  const [xs, ys] = [0, 1].map((i) => corners.map((corner) => corner[i] - [x, y][i]));
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map((n) => Math.round(n) + 0), [0, 40, 0, 20]);
});
