/**
 * config.mjs — Central configuration constants for Travel Buddy.
 * Exports: CONFIG (frozen object of API URLs, cache durations, storage keys, and UI limits).
 */

export const CONFIG = Object.freeze({
  restCountries: {
    baseUrl: "https://api.restcountries.com/countries/v5",
    pageSize: 100,
    maxPages: 5,
    timeoutMs: 10000,
    // Dot-paths verified against live REST Countries v5 to strip heavy translation/native blocks.
    listFields:
      "names.common,names.official,codes.alpha_3,capitals.name,region,subregion,population,currencies,languages.name,flag.url_png,flag.url_svg,flag.description,timezones",
  },
  exchangeRates: {
    baseUrl: "https://open.er-api.com/v6/latest",
    minRefreshMs: 60 * 60 * 1000, // 1 hour minimum between refreshes for the same base
    maxCachedBases: 5,
    timeoutMs: 10000,
  },
  cache: {
    countriesKey: "travelBuddyCountriesCache",
    ratesKey: "travelBuddyRatesCache",
    countriesMaxAgeMs: 3 * 24 * 60 * 60 * 1000, // 3 days per provider policy
    schemaVersion: 1,
  },
  storage: {
    favoritesKey: "travelBuddyFavorites",
    themeKey: "travelBuddyTheme",
    homeCurrencyKey: "travelBuddyHomeCurrency",
  },
  ui: {
    pageSize: 24,
    searchDebounceMs: 300,
    liveAnnounceDebounceMs: 600,
    budgetSaveDebounceMs: 500,
    maxFavorites: 50,
    defaultHomeCurrency: "USD",
  },
});
