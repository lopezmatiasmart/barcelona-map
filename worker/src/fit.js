// What makes a restaurant a good fit for haddock. Edit this text to change the scoring.
export const FIT_DEFINITION = `
haddock is software for restaurants. Owners photograph supplier invoices, and it tracks
costs, margins, suppliers, recipes and stock.

Give each restaurant 0 to 100 points by adding up:
- Independent, 0 to 30: one owner or a small local group scores high. A national or
  international chain or franchise scores 0.
- Full service, 0 to 25: table service with a real kitchen scores high. Fast food,
  takeaway counters and places that mainly sell drinks score low.
- Mid-range price, 0 to 15: price level 2 scores highest, then 3. Levels 1 and 4 score low.
- Active on Google, 0 to 15: many reviews, opening hours filled in and a website score high.
- Varied supplier costs, 0 to 15: cuisines that buy many fresh ingredients with changing
  prices, such as seafood, market or Mediterranean cooking, score high.
`.trim();
