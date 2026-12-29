const FIELDS = [
  "displayName",
  "primaryTypeDisplayName",
  "types",
  "shortFormattedAddress",
  "rating",
  "userRatingCount",
  "priceLevel",
  "regularOpeningHours.weekdayDescriptions",
  "websiteUri",
  "googleMapsUri",
];

const PRICE = {
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

// Finds up to 20 restaurants (Google's limit for one search), most popular first.
export async function findRestaurants({ lat, lng, radius }, apiKey) {
  const response = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": FIELDS.map((field) => `places.${field}`).join(","),
    },
    body: JSON.stringify({
      includedTypes: ["restaurant"],
      excludedPrimaryTypes: ["hotel", "hostel", "ice_cream_shop"], // Google also lists these as restaurants.
      maxResultCount: 20,
      rankPreference: "POPULARITY",
      languageCode: "en",
      locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius } },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Google Places answered ${response.status}: ${await response.text()}`);
  }

  const { places = [] } = await response.json();
  return places.map((place) => ({
    name: place.displayName?.text ?? "Unnamed restaurant",
    cuisine: place.primaryTypeDisplayName?.text ?? "Restaurant",
    types: place.types ?? [],
    address: place.shortFormattedAddress ?? "",
    rating: place.rating ?? null,
    reviews: place.userRatingCount ?? 0,
    price: PRICE[place.priceLevel] ?? null,
    hoursListed: Boolean(place.regularOpeningHours?.weekdayDescriptions?.length),
    website: place.websiteUri ?? null,
    url: place.googleMapsUri ?? null,
  }));
}
