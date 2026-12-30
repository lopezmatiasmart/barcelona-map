"""Rebuilds data/addresses.json from Barcelona's open data. Run it from the repository root."""
import json
import urllib.request

API = "https://opendata-ajuntament.barcelona.cat/data/api/3/action/datastore_search"
ADDRESSES = "50c9b17f-d297-4668-bad4-e1c217580747"
STREETS = "2b010e59-6952-4b27-9c4e-47fcaf64c916"
PAGE = 30_000


def rows(resource):
    found = []
    while True:
        with urllib.request.urlopen(f"{API}?resource_id={resource}&sort=_id&limit={PAGE}&offset={len(found)}", timeout=90) as reply:
            page = json.load(reply)["result"]["records"]
        found += page
        if len(page) < PAGE:
            return found


names = {int(row["codi_via"]): row["nom_oficial"].strip() for row in rows(STREETS)}
streets = {}
skipped = 0
for row in rows(ADDRESSES):
    name = names.get(int(row["codi_carrer"]))
    if not name:
        skipped += 1
        continue
    # Positions are whole numbers of 0.00001 degrees (about a metre), counted from 2 east and 41 north.
    streets.setdefault(name, []).append([
        f'{int(row["numpost"])}{row["llepost"].strip()}',
        round((float(row["longitud_wgs84"]) - 2) * 1e5),
        round((float(row["latitud_wgs84"]) - 41) * 1e5),
    ])

with open("data/addresses.json", "w", encoding="utf-8") as file:
    json.dump(streets, file, ensure_ascii=False, separators=(",", ":"))
print(sum(map(len, streets.values())), "addresses on", len(streets), "streets;", skipped, "skipped")
