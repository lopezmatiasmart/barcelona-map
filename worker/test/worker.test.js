import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import worker from "../src/index.js";

const ORIGIN = "https://example.test";
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const env = (allowed = true) => ({
  ALLOWED_ORIGIN: ORIGIN,
  ANTHROPIC_API_KEY: "test",
  GOOGLE_PLACES_API_KEY: "test",
  SEARCH_LIMIT: { limit: async () => ({ success: allowed }) },
});
const post = (body, origin = ORIGIN) =>
  new Request("https://worker.test", { method: "POST", headers: { Origin: origin }, body: JSON.stringify(body) });
const search = { lat: 41.39, lng: 2.16, radius: 300 };

function fakeServices({ places, scores, stop = "end_turn", googleStatus = 200 }) {
  const calls = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input.url ?? input);
    calls.push({ url, body: JSON.parse(init.body) });
    if (url.includes("places.googleapis.com")) return Response.json({ places }, { status: googleStatus });
    return Response.json({
      id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5",
      stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
      content: [{ type: "text", text: JSON.stringify({ scores }) }],
    });
  };
  return calls;
}

test("returns scored restaurants and leaves out internal fields", async () => {
  const calls = fakeServices({
    places: [
      { displayName: { text: "A" }, priceLevel: "PRICE_LEVEL_MODERATE", userRatingCount: 9 },
      { displayName: { text: "B" } },
    ],
    scores: [{ id: 0, score: 140, reasons: ["a", "b", "c", "d"] }],
  });
  const response = await worker.fetch(post(search), env());
  const { restaurants } = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(restaurants[0], {
    name: "A", cuisine: "Restaurant", address: "", rating: null, reviews: 9, price: 2, url: null,
    score: 100, reasons: ["a", "b", "c"],
  });
  assert.equal(restaurants[1].score, null);
  assert.equal(calls[0].body.locationRestriction.circle.radius, 300);
  assert.equal(calls[1].body.model, "claude-haiku-5-5");
});

test("skips Claude when no restaurants are found", async () => {
  const calls = fakeServices({ places: undefined });
  const response = await worker.fetch(post(search), env());
  assert.deepEqual(await response.json(), { restaurants: [] });
  assert.equal(calls.length, 1);
});

test("rejects bad input, other sites and too many searches without calling anyone", async () => {
  const calls = fakeServices({ places: [] });
  assert.equal((await worker.fetch(post({ lat: 0, lng: 0, radius: 300 }), env())).status, 400);
  assert.equal((await worker.fetch(post({ ...search, radius: 9999 }), env())).status, 400);
  assert.equal((await worker.fetch(post(null), env())).status, 400);
  assert.equal((await worker.fetch(post(search, "https://other.test"), env())).status, 403);
  assert.equal((await worker.fetch(post(search), env(false))).status, 429);
  const noKey = await worker.fetch(post(search), { ...env(), ANTHROPIC_API_KEY: undefined });
  assert.equal(noKey.status, 503);
  assert.equal(calls.length, 0);
});

test("hides the details when Google or Claude fails", async () => {
  fakeServices({ places: [], googleStatus: 403 });
  assert.equal((await worker.fetch(post(search), env())).status, 502);
  fakeServices({ places: [{ displayName: { text: "A" } }], scores: [], stop: "refusal" });
  const response = await worker.fetch(post(search), env());
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /refusal/);
});
