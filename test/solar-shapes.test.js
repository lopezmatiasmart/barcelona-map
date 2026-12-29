import assert from "node:assert/strict";
import { test } from "node:test";
import { countBuildings, findRegions, makeGrid } from "../solar-shapes.js";

const point = { lng: 2.16, lat: 41.4 };

function mark(grid, left, top, width, height, chance = 250) {
  for (let y = top; y < top + height; y++) grid.chances.fill(chance, y * grid.width + left, y * grid.width + left + width);
}
const building = (grid, left, top, right, bottom) => ({
  geometry: {
    type: "Polygon",
    coordinates: [[[left, top], [right, top], [right, bottom], [left, bottom], [left, top]].map(grid.toLngLat)],
  },
});

test("photos cover the whole circle at 25 cm per pixel", () => {
  const grid = makeGrid(point, 200);
  assert.ok(grid.width * 0.25 >= 400);
  const reached = new Uint8Array(grid.width ** 2);
  for (const { left, top } of grid.photos) {
    for (let y = top; y < top + grid.photoSize; y++) reached.fill(1, y * grid.width + left, y * grid.width + left + grid.photoSize);
  }
  for (let y = 0; y < grid.width; y += 5) {
    for (let x = 0; x < grid.width; x += 5) {
      if (grid.isInside([x, y])) assert.equal(reached[y * grid.width + x], 1);
    }
  }
});

test("counts buildings once and leaves out panels that aren't on one", () => {
  const grid = makeGrid(point, 100);
  const middle = grid.width / 2;
  mark(grid, middle, middle, 20, 20); // On the first building.
  mark(grid, middle + 30, middle, 20, 20); // On the same building.
  mark(grid, middle, middle + 200, 20, 20); // On the street.
  mark(grid, middle + 60, middle + 60, 4, 4); // Too small.
  mark(grid, middle - 60, middle, 20, 20, 150); // Not sure enough.
  const home = building(grid, middle - 80, middle - 80, middle + 80, middle + 80);
  const shed = building(grid, middle + 10, middle + 10, middle + 40, middle + 40); // Part of the first building.
  const other = building(grid, middle - 200, middle - 40, middle - 100, middle + 40);
  const regions = findRegions(grid);
  assert.equal(regions.length, 3);
  const result = countBuildings([home, home, shed, other], regions, grid);
  assert.equal(result.buildings, 2);
  assert.equal(result.withPanels, 1);
  assert.equal(result.panels.length, 2);
});

test("outlines follow the panels", () => {
  const grid = makeGrid(point, 100);
  const middle = grid.width / 2;
  mark(grid, middle, middle, 40, 20);
  const { panels } = countBuildings([building(grid, middle - 80, middle - 80, middle + 80, middle + 80)], findRegions(grid), grid);
  const corners = panels[0].outline.map(grid.toPixel);
  const [xs, ys] = [0, 1].map((i) => corners.map((corner) => corner[i] - middle));
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map((n) => Math.round(n) + 0), [0, 40, 0, 20]);
});
