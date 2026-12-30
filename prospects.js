// Lists the buildings where no solar panels were found, biggest first.
const $ = (id) => document.getElementById(id);
const FIRST = 50; // How many show before "Show all".
const number = (n) => n.toLocaleString("en");

let listed = [];
let onChoose = () => {};

function row(building) {
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  const address = document.createElement("span");
  address.textContent = building.address;
  const size = document.createElement("span");
  size.textContent = `${number(building.squareMetres)} m²`;
  button.append(address, size);
  button.addEventListener("click", () => {
    $("prospects-list").querySelector("[aria-current]")?.removeAttribute("aria-current");
    button.setAttribute("aria-current", "true");
    onChoose(building);
  });
  item.append(button);
  return item;
}

function draw(count) {
  $("prospects-list").replaceChildren(...listed.slice(0, count).map(row));
  $("more").hidden = listed.length <= count;
  $("more").textContent = `Show all ${number(listed.length)}`;
}

export function showProspects(buildings, choose) {
  onChoose = choose;
  const without = buildings.filter(({ hasPanels }) => !hasPanels);
  listed = without.filter(({ address }) => address).sort((a, b) => b.squareMetres - a.squareMetres);
  const unknown = without.length - listed.length;
  $("prospects-title").textContent =
    `${number(listed.length)} ${listed.length === 1 ? "building" : "buildings"} with no panels found`;
  $("prospects-note").textContent =
    "Potential customers by address, with the biggest buildings first. The size is the building's footprint. " +
    "Click one to see its roof, because the scan can miss panels." +
    (unknown ? ` ${number(unknown)} more ${unknown === 1 ? "building has" : "buildings have"} no known address, often sheds or inner blocks.` : "") +
    " Addresses from Open Data BCN, Ajuntament de Barcelona.";
  $("download").disabled = !listed.length;
  $("prospects").hidden = !buildings.length;
  draw(FIRST);
}

$("more").addEventListener("click", () => {
  draw(Infinity);
  $("prospects-list").children[FIRST]?.firstChild.focus();
});

$("download").addEventListener("click", () => {
  const cell = (text) => `"${String(text).replaceAll('"', '""')}"`;
  const lines = [
    ["Address", "Footprint in m2", "Latitude", "Longitude"],
    ...listed.map(({ address, squareMetres, middle: [lng, lat] }) => [address, squareMetres, lat.toFixed(6), lng.toFixed(6)]),
  ];
  // The mark at the start makes Excel read accents correctly.
  const file = new Blob(["\uFEFF" + lines.map((line) => line.map(cell).join(",")).join("\r\n")], { type: "text/csv" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = "buildings-without-solar-panels.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
