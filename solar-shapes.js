// Turns the model's answers into outlines on the map, and matches them to buildings.
const METRES_PER_PIXEL = 0.25; // The detail of the aerial photos.
const PHOTO_SIZE = 416; // The size the model expects, in pixels.
const STEP = 352; // Photos overlap by 64 pixels, so panels on an edge are seen whole in one of them.
const LIKELY = 128; // A pixel counts as solar panel from this chance up, out of 255.
const SURE = 205; // A group of pixels needs at least one this sure.
const SMALLEST = 8; // Square metres. Smaller spots are usually mistakes or fragments.
const ON_ROOF = 0.3; // The share of a group that has to be on a building.
const MARGIN = 120; // Pixels, so 30 metres.
const BLOCK = 200; // Pixels.
const REACH = 60; // Pixels. An address belongs to a building at most this far away, 15 metres.
const EARTH = 6_378_137;

const toMap = ([lng, lat]) => [
  (EARTH * lng * Math.PI) / 180,
  EARTH * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
];
const toLngLat = ([x, y]) => [
  (x / EARTH) * (180 / Math.PI),
  (2 * Math.atan(Math.exp(y / EARTH)) - Math.PI / 2) * (180 / Math.PI),
];

// A box of the given size in metres around a point, as { west, south, east, north } in degrees.
export function boxAround({ lng, lat }, across) {
  const up = across / 2 / 111_320;
  const side = up / Math.cos((lat * Math.PI) / 180);
  return { west: lng - side, south: lat - up, east: lng + side, north: lat + up };
}

// The width and height of a box in metres.
export function boxSize({ west, south, east, north }) {
  const middle = ((south + north) / 2) * (Math.PI / 180);
  return [(east - west) * 111_320 * Math.cos(middle), (north - south) * 111_320];
}

// One big sheet of pixels that covers the box, filled in photo by photo.
export function makeGrid(area) {
  // Map metres (EPSG:3857) are longer than real ones this far north.
  const pixel = METRES_PER_PIXEL / Math.cos((((area.south + area.north) / 2) * Math.PI) / 180);
  const [areaWest, areaNorth] = toMap([area.west, area.north]);
  const [areaEast, areaSouth] = toMap([area.east, area.south]);
  const size = (length) => Math.max(0, Math.ceil((length / pixel - PHOTO_SIZE) / STEP)) * STEP + PHOTO_SIZE;
  // Looks a little past the edges too, to see the whole roof of buildings that stick out.
  const width = size(areaEast - areaWest + 2 * MARGIN * pixel);
  const height = size(areaNorth - areaSouth + 2 * MARGIN * pixel);
  const west = (areaWest + areaEast) / 2 - (width / 2) * pixel;
  const north = (areaNorth + areaSouth) / 2 + (height / 2) * pixel;
  const chances = new Uint8Array(width * height);

  const photos = [];
  for (let top = 0; top + PHOTO_SIZE <= height; top += STEP) {
    for (let left = 0; left + PHOTO_SIZE <= width; left += STEP) {
      const box = [
        west + left * pixel, north - (top + PHOTO_SIZE) * pixel,
        west + (left + PHOTO_SIZE) * pixel, north - top * pixel,
      ];
      photos.push({ left, top, box });
    }
  }

  const toPixel = (position) => {
    const [x, y] = toMap(position);
    return [(x - west) / pixel, (north - y) / pixel];
  };
  const [insideLeft, insideTop] = toPixel([area.west, area.north]);
  const [insideRight, insideBottom] = toPixel([area.east, area.south]);

  return {
    width, height, chances, photos, toPixel,
    photoSize: PHOTO_SIZE,
    add({ left, top }, found) {
      for (let row = 0; row < PHOTO_SIZE; row++) {
        for (let column = 0; column < PHOTO_SIZE; column++) {
          const at = (top + row) * width + left + column;
          chances[at] = Math.max(chances[at], found[row * PHOTO_SIZE + column]);
        }
      }
    },
    isInside: ([column, row]) =>
      column >= insideLeft && column <= insideRight && row >= insideTop && row <= insideBottom,
    toLngLat: ([column, row]) => toLngLat([west + column * pixel, north - row * pixel]),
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

// Groups touching solar panel pixels, and leaves out the small and unsure groups.
export function findRegions({ width, height, chances }) {
  const seen = new Uint8Array(chances.length);
  const regions = [];
  for (let start = 0; start < chances.length; start++) {
    if (seen[start] || chances[start] < LIKELY) continue;
    seen[start] = 1;
    const pixels = [start];
    let surest = 0;
    for (let i = 0; i < pixels.length; i++) {
      const at = pixels[i];
      const column = at % width;
      const row = (at - column) / width;
      surest = Math.max(surest, chances[at]);
      const around = [
        column > 0 && at - 1, column < width - 1 && at + 1,
        row > 0 && at - width, row < height - 1 && at + width,
      ];
      for (const next of around) {
        if (next === false || seen[next] || chances[next] < LIKELY) continue;
        seen[next] = 1;
        pixels.push(next);
      }
    }
    if (surest < SURE || pixels.length * METRES_PER_PIXEL ** 2 < SMALLEST) continue;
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

const ringArea = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => {
  const [nextX, nextY] = ring[(i + 1) % ring.length];
  return sum + x * nextY - nextX * y;
}, 0)) / 2;

function distanceTo(rings, [x, y]) {
  if (isOn(rings, [x, y])) return 0;
  let nearest = Infinity;
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1];
      const [dx, dy] = [ring[i][0] - ax, ring[i][1] - ay];
      const along = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      nearest = Math.min(nearest, Math.hypot(ax + along * dx - x, ay + along * dy - y));
    }
  }
  return nearest;
}

// Turns the building outlines from the map into a list that can be searched by place.
export function makeBuildings(features, grid) {
  const outlines = new Map();
  for (const { geometry } of features) {
    const shapes = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    for (const shape of shapes) {
      const rings = shape.map((ring) => ring.map(grid.toPixel));
      const columns = rings[0].map(([column]) => column);
      const rows = rings[0].map(([, row]) => row);
      const box = [Math.min(...columns), Math.min(...rows), Math.max(...columns), Math.max(...rows)];
      const middle = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
      const [outside, ...holes] = rings.map(ringArea);
      const squareMetres = (outside - holes.reduce((sum, hole) => sum + hole, 0)) * METRES_PER_PIXEL ** 2;
      // A building near the edge of a map tile comes twice. Rounding to 2 metres joins the copies.
      outlines.set(box.map((n) => Math.round(n / 8)).join(), {
        rings, box, middle, squareMetres, inArea: grid.isInside(middle), hasPanels: false, addresses: [],
      });
    }
  }

  // Lists the buildings in each block of the grid, so a spot is only compared with those near it.
  const blocks = new Map();
  const near = ([x, y]) => blocks.get(`${Math.floor(x / BLOCK)},${Math.floor(y / BLOCK)}`) ?? [];
  const at = ([x, y]) => near([x, y]).find(({ rings, box: [left, top, right, bottom] }) =>
    x >= left && x <= right && y >= top && y <= bottom && isOn(rings, [x, y]));
  const all = [];
  for (const building of [...outlines.values()].sort((a, b) => size(b.box) - size(a.box))) {
    // The map also outlines the parts of a building, such as a tower or a shed. Those aren't counted again.
    if (at(building.middle)) continue;
    all.push(building);
    const [left, top, right, bottom] = building.box;
    // Reaches a little further than the building, to find it from an address on the pavement.
    for (let x = Math.floor((left - REACH) / BLOCK); x <= (right + REACH) / BLOCK; x++) {
      for (let y = Math.floor((top - REACH) / BLOCK); y <= (bottom + REACH) / BLOCK; y++) {
        const key = `${x},${y}`;
        if (!blocks.has(key)) blocks.set(key, []);
        blocks.get(key).push(building);
      }
    }
  }

  return {
    inArea: all.filter((building) => building.inArea),
    at,
    nearest(spot) {
      let best = null;
      let away = REACH;
      for (const building of near(spot)) {
        const distance = distanceTo(building.rings, spot);
        if (distance < away) [best, away] = [building, distance];
      }
      return best;
    },
  };
}

// Marks the buildings that have panels and returns the panels' outlines. Panels that aren't on a
// building, such as blue sports courts mistaken for panels, are left out.
export function placePanels(regions, buildings, grid) {
  const outlines = [];
  for (const pixels of regions) {
    const every = Math.ceil(pixels.length / 40);
    const samples = pixels.filter((_, i) => i % every === 0);
    const hits = new Map();
    for (const at of samples) {
      const building = buildings.at([(at % grid.width) + 0.5, Math.floor(at / grid.width) + 0.5]);
      if (building) hits.set(building, (hits.get(building) ?? 0) + 1);
    }
    const onRoof = [...hits.values()].reduce((sum, n) => sum + n, 0);
    if (onRoof / samples.length < ON_ROOF) continue;
    // One group can cover neighbouring roofs, so every building with a good part of it counts.
    const covered = [...hits].filter(([, count]) => count / onRoof >= 0.25).map(([building]) => building);
    for (const building of covered) building.hasPanels = true;
    if (!covered.some((building) => building.inArea)) continue;

    const own = new Set(pixels);
    const loop = traceOutline(pixels, (column, row) =>
      column >= 0 && column < grid.width && row >= 0 && own.has(row * grid.width + column), grid.width);
    outlines.push(simplify([...loop, loop[0]], 1.3).map(grid.toLngLat));
  }
  return outlines;
}

// Gives each address to the building it is on, or else the nearest one.
export function placeAddresses(streets, buildings, grid) {
  const [left, top, right, bottom] = [-400, -400, grid.width + 400, grid.height + 400];
  for (const [street, numbers] of Object.entries(streets)) {
    for (const [number, east, north] of numbers) {
      const spot = grid.toPixel([2 + east / 1e5, 41 + north / 1e5]);
      if (spot[0] < left || spot[0] > right || spot[1] < top || spot[1] > bottom) continue;
      buildings.nearest(spot)?.addresses.push({ street, number });
    }
  }
}

// Writes a building's addresses in one line, such as "Carrer de Verdi 12, 14 · Carrer de l'Or 3".
export function writeAddresses(addresses) {
  const streets = new Map();
  for (const { street, number } of addresses) streets.set(street, [...(streets.get(street) ?? []), number]);
  return [...streets]
    .map(([street, numbers]) => `${street} ${[...new Set(numbers)].sort((a, b) => parseInt(a) - parseInt(b)).join(", ")}`)
    .join(" · ");
}
