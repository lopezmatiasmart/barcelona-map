// Turns the model's answers into outlines on the map, and matches them to buildings.
const METRES_PER_PIXEL = 0.25; // The detail of the aerial photos.
const PHOTO_SIZE = 416; // The size the model expects, in pixels.
const STEP = 352; // Photos overlap by 64 pixels, so panels on an edge are seen whole in one of them.
const LIKELY = 128; // A pixel counts as solar panel from this chance up, out of 255.
const SURE = 205; // A group of pixels needs at least one this sure.
const SMALLEST = 8; // Square metres. Smaller spots are usually mistakes or fragments.
const ON_ROOF = 0.3; // The share of a group that has to be on a building.
const BLOCK = 200; // Pixels.
const EARTH = 6_378_137;

const toMap = ([lng, lat]) => [
  (EARTH * lng * Math.PI) / 180,
  EARTH * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
];
const toLngLat = ([x, y]) => [
  (x / EARTH) * (180 / Math.PI),
  (2 * Math.atan(Math.exp(y / EARTH)) - Math.PI / 2) * (180 / Math.PI),
];

// One big square of pixels around the circle, filled in photo by photo.
export function makeGrid({ lng, lat }, radius) {
  const across = Math.ceil((2 * radius) / METRES_PER_PIXEL);
  const count = Math.max(1, Math.ceil((across - PHOTO_SIZE) / STEP) + 1);
  const width = (count - 1) * STEP + PHOTO_SIZE;
  const middle = width / 2;
  const reach = radius / METRES_PER_PIXEL;
  // Map metres (EPSG:3857) are longer than real ones this far north.
  const pixel = METRES_PER_PIXEL / Math.cos((lat * Math.PI) / 180);
  const [x, y] = toMap([lng, lat]);
  const west = x - middle * pixel;
  const north = y + middle * pixel;
  const chances = new Uint8Array(width * width);

  const photos = [];
  for (let top = 0; top < width - PHOTO_SIZE + 1; top += STEP) {
    for (let left = 0; left < width - PHOTO_SIZE + 1; left += STEP) {
      const nearest = Math.hypot(
        Math.max(left - middle, 0, middle - left - PHOTO_SIZE),
        Math.max(top - middle, 0, middle - top - PHOTO_SIZE),
      );
      if (nearest >= reach) continue;
      const box = [
        west + left * pixel, north - (top + PHOTO_SIZE) * pixel,
        west + (left + PHOTO_SIZE) * pixel, north - top * pixel,
      ];
      photos.push({ left, top, box });
    }
  }

  return {
    width, chances, photos,
    photoSize: PHOTO_SIZE,
    add({ left, top }, found) {
      for (let row = 0; row < PHOTO_SIZE; row++) {
        for (let column = 0; column < PHOTO_SIZE; column++) {
          const at = (top + row) * width + left + column;
          chances[at] = Math.max(chances[at], found[row * PHOTO_SIZE + column]);
        }
      }
    },
    isInside: ([column, row]) => Math.hypot(column - middle, row - middle) <= reach,
    toLngLat: ([column, row]) => toLngLat([west + column * pixel, north - row * pixel]),
    toPixel(position) {
      const [px, py] = toMap(position);
      return [(px - west) / pixel, (north - py) / pixel];
    },
  };
}

// Walks along the pixel edges around a group and returns its longest loop, which is the outside.
function traceOutline(pixels, isIn, width) {
  const corners = width + 1;
  const exits = new Map();
  const edge = (from, to) => exits.set(from, [...(exits.get(from) ?? []), to]);
  for (const at of pixels) {
    const column = at % width;
    const row = (at - column) / width;
    const corner = row * corners + column;
    if (!isIn(column, row - 1)) edge(corner, corner + 1);
    if (!isIn(column + 1, row)) edge(corner + 1, corner + corners + 1);
    if (!isIn(column, row + 1)) edge(corner + corners + 1, corner + corners);
    if (!isIn(column - 1, row)) edge(corner + corners, corner);
  }
  let longest = [];
  for (const start of exits.keys()) {
    const loop = [];
    let at = start;
    while (exits.get(at)?.length) {
      loop.push([at % corners, Math.floor(at / corners)]);
      at = exits.get(at).pop();
    }
    if (loop.length > longest.length) longest = loop;
  }
  return longest;
}

// Drops corners that are within `tolerance` pixels of a straight line, to smooth out the pixel steps.
function simplify(line, tolerance) {
  if (line.length < 3) return line;
  const [ax, ay] = line[0];
  const [bx, by] = line.at(-1);
  const length = Math.hypot(bx - ax, by - ay);
  let far = 0;
  let farthest = 0;
  line.forEach(([x, y], i) => {
    const away = length
      ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length
      : Math.hypot(x - ax, y - ay);
    if (away > farthest) [far, farthest] = [i, away];
  });
  if (farthest <= tolerance) return [line[0], line.at(-1)];
  return [...simplify(line.slice(0, far + 1), tolerance).slice(0, -1), ...simplify(line.slice(far), tolerance)];
}

// Groups touching solar panel pixels, and leaves out the small, unsure and out-of-circle groups.
export function findRegions({ width, chances, isInside }) {
  const seen = new Uint8Array(chances.length);
  const regions = [];
  for (let start = 0; start < chances.length; start++) {
    if (seen[start] || chances[start] < LIKELY) continue;
    seen[start] = 1;
    const pixels = [start];
    let surest = 0;
    let columns = 0;
    let rows = 0;
    for (let i = 0; i < pixels.length; i++) {
      const at = pixels[i];
      const column = at % width;
      const row = (at - column) / width;
      surest = Math.max(surest, chances[at]);
      columns += column + 0.5;
      rows += row + 0.5;
      const around = [
        column > 0 && at - 1, column < width - 1 && at + 1,
        row > 0 && at - width, row < width - 1 && at + width,
      ];
      for (const next of around) {
        if (next === false || seen[next] || chances[next] < LIKELY) continue;
        seen[next] = 1;
        pixels.push(next);
      }
    }
    if (surest < SURE || pixels.length * METRES_PER_PIXEL ** 2 < SMALLEST) continue;
    if (!isInside([columns / pixels.length, rows / pixels.length])) continue;
    regions.push(pixels);
  }
  return regions;
}

const size = ([left, top, right, bottom]) => (right - left) * (bottom - top);

function isOn(rings, [x, y]) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
  }
  return inside;
}

// Counts the buildings centred in the circle. Panels that aren't on a building, such as
// blue sports courts mistaken for panels, are left out.
export function countBuildings(features, regions, grid) {
  const buildings = new Map();
  for (const { geometry } of features) {
    const shapes = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    for (const shape of shapes) {
      const rings = shape.map((ring) => ring.map(grid.toPixel));
      const columns = rings[0].map(([column]) => column);
      const rows = rings[0].map(([, row]) => row);
      const box = [Math.min(...columns), Math.min(...rows), Math.max(...columns), Math.max(...rows)];
      const middle = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
      // A building near the edge of a map tile comes twice. Rounding to 2 metres joins the copies.
      buildings.set(box.map((n) => Math.round(n / 8)).join(), { rings, box, middle, counts: grid.isInside(middle) });
    }
  }

  // Lists the buildings in each block of the grid, so a spot is only compared with those near it.
  const blocks = new Map();
  const blockAt = ([x, y]) => `${Math.floor(x / BLOCK)},${Math.floor(y / BLOCK)}`;
  const largestFirst = [...buildings.values()].sort((a, b) => size(b.box) - size(a.box));
  const buildingAt = ([x, y]) => blocks.get(blockAt([x, y]))?.find(({ rings, box: [left, top, right, bottom] }) =>
    x >= left && x <= right && y >= top && y <= bottom && isOn(rings, [x, y]));
  let total = 0;
  for (const building of largestFirst) {
    // The map also outlines the parts of a building, such as a tower or a shed. Those aren't counted again.
    if (buildingAt(building.middle)) continue;
    const [left, top, right, bottom] = building.box;
    for (let x = Math.floor(left / BLOCK); x <= right / BLOCK; x++) {
      for (let y = Math.floor(top / BLOCK); y <= bottom / BLOCK; y++) {
        const key = `${x},${y}`;
        if (!blocks.has(key)) blocks.set(key, []);
        blocks.get(key).push(building);
      }
    }
    if (building.counts) total += 1;
  }

  const withPanels = new Set();
  const panels = [];
  for (const pixels of regions) {
    const every = Math.ceil(pixels.length / 40);
    const samples = pixels.filter((_, i) => i % every === 0);
    const hits = new Map();
    for (const at of samples) {
      const building = buildingAt([(at % grid.width) + 0.5, Math.floor(at / grid.width) + 0.5]);
      if (building) hits.set(building, (hits.get(building) ?? 0) + 1);
    }
    const onRoof = [...hits.values()].reduce((sum, n) => sum + n, 0) / samples.length;
    if (onRoof < ON_ROOF) continue;
    const [main] = [...hits].sort((a, b) => b[1] - a[1])[0];
    if (main.counts) withPanels.add(main);

    const own = new Set(pixels);
    const loop = traceOutline(pixels, (column, row) =>
      column >= 0 && column < grid.width && row >= 0 && own.has(row * grid.width + column), grid.width);
    const outline = simplify([...loop, loop[0]], 1.3).map(grid.toLngLat);
    panels.push({ outline });
  }
  return { panels, buildings: total, withPanels: withPanels.size };
}
