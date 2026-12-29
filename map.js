// South-west and north-east corners of the city of Barcelona.
const BARCELONA = [
  [41.32, 2.07],
  [41.468, 2.229],
];

const map = L.map("map").fitBounds(BARCELONA);

L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);
