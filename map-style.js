// The look of the map. Change the colors here.
const color = {
  land: "#f5f1e8",
  town: "#efe9dc",
  building: "#e6ddcc",
  park: "#dfe2cb",
  wood: "#d5dbc1",
  sand: "#f3e6c8",
  water: "#c5d5d8",
  airport: "#e9e3d7",
  street: "#fdfbf6",
  streetEdge: "#e3dac8",
  mainRoad: "#f3d3c1",
  mainRoadEdge: "#e2b49d",
  highway: "#e39a7e",
  highwayEdge: "#c97a5b",
  rail: "#c9c0b0",
  border: "#b9ab97",
  text: "#4a463e",
  softText: "#7a7265",
  cityText: "#b0532f",
  waterText: "#5f7f86",
  greenText: "#66734c",
  halo: "#fbf8f1",
};

const regular = ["Noto Sans Regular"];
const bold = ["Noto Sans Bold"];
const italic = ["Noto Sans Italic"];

// Grows a line or text smoothly between [zoom, size] pairs.
const grow = (...stops) => ["interpolate", ["exponential", 1.4], ["zoom"], ...stops.flat()];
const isClass = (...names) => ["match", ["get", "class"], names, true, false];
const base = { source: "tiles" };

const fill = (id, layer, fillColor, filter, extra = {}) => ({
  ...base, id, type: "fill", "source-layer": layer,
  ...(filter && { filter }),
  paint: { "fill-color": fillColor },
  ...extra,
});

const line = (id, layer, lineColor, width, filter, extra = {}) => ({
  ...base, id, type: "line", "source-layer": layer,
  ...(filter && { filter }),
  layout: { "line-cap": "round", "line-join": "round" },
  paint: { "line-color": lineColor, "line-width": width },
  ...extra,
});

const label = (id, layer, textColor, size, filter, { minzoom = 0, font = regular, layout = {} } = {}) => ({
  ...base, id, type: "symbol", "source-layer": layer, minzoom,
  ...(filter && { filter }),
  layout: { "text-field": ["get", "name"], "text-font": font, "text-size": size, "text-max-width": 8, ...layout },
  paint: { "text-color": textColor, "text-halo-color": color.halo, "text-halo-width": 1.4 },
});

const roads = [
  { id: "path", classes: ["path", "track"], minzoom: 14, width: [[14, 0.6], [19, 5]] },
  { id: "small", classes: ["minor", "service"], minzoom: 12, width: [[12, 0.4], [15, 2.5], [19, 16]] },
  { id: "medium", classes: ["tertiary", "secondary"], minzoom: 10, width: [[10, 0.5], [14, 3], [19, 22]] },
  { id: "main", classes: ["primary", "trunk"], minzoom: 8, width: [[8, 0.6], [12, 1.8], [15, 6], [19, 26]], main: true },
  { id: "highway", classes: ["motorway"], minzoom: 5, width: [[5, 0.6], [11, 2], [15, 7], [19, 28]], highway: true },
];
const roadFill = (r) => (r.highway ? color.highway : r.main ? color.mainRoad : color.street);
const roadEdge = (r) => (r.highway ? color.highwayEdge : r.main ? color.mainRoadEdge : color.streetEdge);
const roadFilter = (r) => ["all", isClass(...r.classes), ["!=", ["geometry-type"], "Polygon"]];

export const mapStyle = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    tiles: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
  },
  layers: [
    { id: "land", type: "background", paint: { "background-color": color.land } },
    fill("town", "landuse", color.town, isClass("residential", "commercial", "industrial", "retail")),
    fill("wood", "landcover", color.wood, isClass("wood")),
    fill("grass", "landcover", color.park, isClass("grass")),
    fill("sand", "landcover", color.sand, isClass("sand")),
    fill("park", "park", color.park, null, { paint: { "fill-color": color.park, "fill-opacity": 0.6 } }),
    fill("water", "water", color.water, ["!=", ["get", "brunnel"], "tunnel"]),
    line("river", "waterway", color.water, grow([9, 0.6], [18, 8]), ["!=", ["get", "brunnel"], "tunnel"]),
    fill("airport", "aeroway", color.airport, ["==", ["geometry-type"], "Polygon"]),
    line("runway", "aeroway", color.street, grow([10, 1], [16, 24]), isClass("runway")),
    fill("building", "building", color.building, null, {
      minzoom: 13,
      paint: {
        "fill-color": color.building,
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0, 15, 1],
      },
    }),
    ...roads.filter((r) => r.id !== "path").map((r) =>
      line(`${r.id}-road-edge`, "transportation", roadEdge(r), grow(...r.width.map(([z, w]) => [z, w + 1.4])), roadFilter(r), { minzoom: Math.max(r.minzoom, 12) })),
    ...roads.map((r) =>
      line(`${r.id}-road`, "transportation", roadFill(r), grow(...r.width), roadFilter(r), { minzoom: r.minzoom })),
    line("rail", "transportation", color.rail, grow([10, 0.6], [18, 3]), ["all", isClass("rail"), ["!=", ["get", "brunnel"], "tunnel"]], { minzoom: 10 }),
    line("border", "boundary", color.border, 1, ["all", ["<=", ["get", "admin_level"], 6], ["!=", ["get", "maritime"], 1]], {
      paint: { "line-color": color.border, "line-width": 1, "line-dasharray": [3, 3] },
    }),

    label("street-name", "transportation_name", color.softText, grow([13, 10], [18, 14]), null, {
      minzoom: 13,
      layout: { "symbol-placement": "line" },
    }),
    label("water-name", "water_name", color.waterText, 13, null, { font: italic }),
    label("place-of-interest", "poi", color.softText, 11, ["<=", ["get", "rank"], 14], { minzoom: 15 }),
    label("park-name", "poi", color.greenText, 11, isClass("park"), { minzoom: 14, font: italic }),
    label("airport-name", "aerodrome_label", color.softText, 12, null, { minzoom: 10, font: italic }),
    label("neighbourhood", "place", color.softText, grow([13, 11], [16, 14]), isClass("neighbourhood", "quarter"), { minzoom: 13 }),
    label("district", "place", color.text, grow([11, 11], [15, 16]), isClass("suburb"), { minzoom: 11 }),
    label("village", "place", color.softText, 11, isClass("village"), { minzoom: 11 }),
    label("nearby-town", "place", color.text, grow([8, 11], [14, 16]), isClass("town"), { minzoom: 8 }),
    label("city", "place", color.text, grow([6, 12], [13, 18]), ["all", isClass("city"), ["!=", ["get", "name"], "Barcelona"]], { minzoom: 6 }),
    label("barcelona", "place", color.cityText, grow([5, 15], [13, 26]), ["all", isClass("city"), ["==", ["get", "name"], "Barcelona"]], { font: bold }),
  ],
};
