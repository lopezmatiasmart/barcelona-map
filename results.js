// Google's terms for customers in Europe don't allow its restaurant details on or next to a map,
// so the results take the map's place instead of sitting beside it.
const $ = (id) => document.getElementById(id);

const SORTS = {
  score: (a, b) => (b.score ?? -1) - (a.score ?? -1),
  "score-low": (a, b) => (a.score ?? 101) - (b.score ?? 101),
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
  reviews: (a, b) => b.reviews - a.reviews,
};

let restaurants = [];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function fit(score) {
  if (score === null) return ["none", "Not scored"];
  if (score >= 70) return ["strong", "Strong fit"];
  if (score >= 40) return ["possible", "Possible fit"];
  return ["weak", "Weak fit"];
}

function card({ name, cuisine, address, rating, reviews, price, url, score, reasons }) {
  const [level, label] = fit(score);
  const item = element("li", "card");

  const badge = element("div", `badge ${level}`);
  badge.append(element("strong", "", score === null ? "–" : String(score)), element("span", "", label));

  const body = element("div", "body");
  const title = element("h3");
  if (url?.startsWith("https://")) {
    const link = element("a", "", name);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    title.append(link);
  } else {
    title.textContent = name;
  }
  const facts = [
    cuisine,
    price && "€".repeat(price),
    rating && `★ ${rating} (${reviews.toLocaleString("en")} reviews)`,
    address,
  ].filter(Boolean);
  const why = element("ul");
  why.append(...reasons.map((reason) => element("li", "", reason)));
  body.append(title, element("p", "facts", facts.join(" · ")), why);

  item.append(badge, body);
  return item;
}

function draw() {
  const cuisine = $("cuisine").value;
  const price = $("price").value;
  const shown = restaurants
    .filter((r) => !cuisine || r.cuisine === cuisine)
    .filter((r) => !price || String(r.price ?? "unknown") === price)
    .sort(SORTS[$("sort").value]);
  $("list").replaceChildren(...shown.map(card));
  $("empty").hidden = shown.length > 0;
  $("empty").textContent = restaurants.length
    ? "No restaurants match these filters."
    : "No restaurants found here. Go back and try a bigger radius.";
}

export function showResults(found, { area, isExample }) {
  restaurants = found;
  const count = `${found.length} ${found.length === 1 ? "restaurant" : "restaurants"}`;
  // Google returns at most 20 places for one search.
  $("results-title").textContent = found.length === 20 ? `The 20 most popular within ${area}` : `${count} within ${area}`;
  $("example-note").hidden = !isExample;
  $("credit").hidden = isExample;

  const cuisines = [...new Set(found.map((r) => r.cuisine))].sort();
  $("cuisine").replaceChildren(new Option("Any", ""), ...cuisines.map((name) => new Option(name, name)));
  $("sort").value = "score";
  $("price").value = "";
  draw();
}

for (const id of ["sort", "cuisine", "price"]) $(id).addEventListener("change", draw);
