import { findRestaurants } from "./places.js";
import { scoreRestaurants } from "./score.js";

const AREA = { south: 41.3, north: 41.48, west: 2.04, east: 2.24 };

function readSearch(body) {
  const { lat, lng, radius } = body ?? {};
  const valid =
    [lat, lng, radius].every(Number.isFinite) &&
    lat >= AREA.south && lat <= AREA.north &&
    lng >= AREA.west && lng <= AREA.east &&
    radius >= 300 && radius <= 2000;
  return valid ? { lat, lng, radius } : null;
}

export default {
  async fetch(request, env) {
    const headers = {
      "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN,
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "POST",
      "Cache-Control": "no-store",
      Vary: "Origin",
    };
    const reply = (status, data) => Response.json(data, { status, headers });

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return reply(405, { error: "Send a POST request." });
    if (request.headers.get("Origin") !== env.ALLOWED_ORIGIN) {
      return reply(403, { error: "This service only works from the map website." });
    }

    const search = readSearch(await request.json().catch(() => null));
    if (!search) return reply(400, { error: "Pick a point in Barcelona and a radius from 300 m to 2 km." });

    const { success } = await env.SEARCH_LIMIT.limit({ key: "all" });
    if (!success) return reply(429, { error: "Too many searches right now. Please try again in a minute." });

    const missing = ["GOOGLE_PLACES_API_KEY", "ANTHROPIC_API_KEY"].filter((name) => !env[name]);
    if (missing.length) {
      return reply(503, { error: `The live search isn't set up yet. Missing: ${missing.join(", ")}.` });
    }

    let step = "Google";
    try {
      const found = await findRestaurants(search, env.GOOGLE_PLACES_API_KEY);
      step = "Claude";
      const restaurants = found.length ? await scoreRestaurants(found, env.ANTHROPIC_API_KEY) : [];
      return reply(200, {
        restaurants: restaurants.map(({ types, website, hoursListed, ...shown }) => shown),
      });
    } catch (error) {
      console.error(error); // Shown in the Worker's logs, never to visitors.
      return reply(502, { error: `${step} didn't answer the search. Please try again in a moment.` });
    }
  },
};
