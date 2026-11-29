# How Travel Buddy Works

This guide walks through how Travel Buddy works from start to finish so you can explain every part of it in a code review.

## 1. Home page load (`index.html` → `src/js/main.js`)
1. Before CSS loads, a tiny inline `<script>` in `<head>` reads `travelBuddyTheme` from `localStorage` (or checks `prefers-color-scheme: dark`) and sets `data-theme` on `<html>` so the page never flashes the wrong theme.
2. `main.js` calls `initTheme()` (`src/js/theme.mjs`), creates `new ExternalServices()` (`src/js/ExternalServices.mjs`) and `new Favorites()` (`src/js/favorites.mjs`), and syncs the favorites badge counts.
3. `initHome()` shows 12 skeleton cards (`createSkeletonCards` in `src/js/ui.mjs`) and calls `services.getAllCountries()`.
4. If `travelBuddyCountriesCache` in `localStorage` is less than 3 days old, `getAllCountries()` returns it immediately with zero network requests. Otherwise it pages through REST Countries v5 (`limit=100`, `offset=0, 100, 200`), runs `normalizeCountry()` on each item, and caches the array.
5. `populateRegions()` builds the Region dropdown from the distinct `region` values in the data, and `applyFiltersAndRender()` renders the first 24 cards (`CONFIG.ui.pageSize`).

## 2. Search, filter, sort, and pagination
- Typing in `#search-input` runs a **debounced** (`300 ms`) callback (`debounce()` in `src/js/utils.mjs`).
- `filterCountries()` normalizes accents (`NFD`), lower-cases, and checks `name`, `officialName`, and `capitals` using `.includes()` (no `RegExp` on user input).
- `sortCountries()` sorts a shallow copy using `Intl.Collator` for names or numeric comparison for population (`null` last).
- All filtering and sorting happen **locally** in memory—zero API calls while typing.
- Clicking **Load more countries** appends the next 24 cards and moves focus to the first newly added card.

## 3. Details page (`details.html` → `src/js/CountryDetails.mjs`)
1. `CountryDetails.init()` reads `?code=` from the URL and validates it against `/^[A-Z]{3}$/`. Invalid codes immediately show the not-found state without making an API call.
2. It launches two independent requests in parallel with `Promise.allSettled([services.getCountryByCode(code), services.getExchangeRates(homeCurrency)])`:
   - `getCountryByCode()` checks `travelBuddyCountriesCache` first; only if missing does it fetch `/codes.alpha_3/<CODE>`.
   - `getExchangeRates()` checks `travelBuddyRatesCache` (valid until `time_next_update_unix` or at least 1 hour) before calling `open.er-api.com/v6/latest/<BASE>`.
3. Because of `Promise.allSettled`, if exchange rates fail, the country profile still renders normally and only the converter/budget shows a Retry banner.

## 4. Currency converter, budget calculator, and export (`src/js/CurrencyConverter.mjs`, `src/js/export.mjs`)
- **Worked example:** Suppose `homeCurrency = "USD"`, `destinationCurrency = "JPY"`, `rate = 150.20`, `dailyBudget = 80`, `days = 7`:
  - Converter with `amount = 100`: `100 * 150.20 = 15,020 JPY`. Swapping direction (`toHome`) divides instead: `15020 / 150.20 = 100.00 USD` without making a new API request.
  - Budget: `totalHome = 80 * 7 = 560.00 USD`; `totalDestination = 560 * 150.20 = 84,112 JPY`.
- **Export:** `buildSummaryText()` and `buildSummaryCsv()` build the files in memory (`Blob` + `URL.createObjectURL`), and CSV escapes formula-leading characters (`=`, `+`, `-`, `@`) and prepends a UTF-8 BOM (`\uFEFF`) so Excel displays symbols like `¥` properly.

## 5. Favorites and cross-tab sync (`src/js/favorites.mjs`)
- `Favorites` stores `{ version: 1, items: [...] }` under `travelBuddyFavorites` (capped at 50 items).
- UI components subscribe via `favorites.subscribe(...)` so heart buttons, header badges, and the Saved Trips list stay in sync—including across open browser tabs via the `window` `storage` event.

## 6. Static vs. dynamic markup
- **Static HTML:** document shell, `<header>`, search form, filter `<select>`s, empty containers (`#country-grid`, `#favorites-list`, `#profile-content`, `#converter-content`, `#budget-content`), `<footer>`, and mobile `.bottom-nav`.
- **Dynamic JS:** country cards, skeleton cards, results summary, saved trip rows, profile `<dl>` rows, currency `<select>` options, converter/budget outputs, status/error banners, and the details page `<title>`.

## 7. Ten questions an instructor might ask
1. **Why do you debounce the search?** To wait 300 ms after the user stops typing before filtering and updating the DOM/live region, keeping typing smooth and avoiding noisy screen-reader announcements.
2. **Why do you use `textContent` instead of `innerHTML`?** API data is untrusted; `textContent` inserts plain text so any `<script>` or HTML markup in external data cannot execute (preventing XSS).
3. **What does `Promise.allSettled` do and why use it?** It waits for both the country request and exchange-rate request to finish without failing fast, so an exchange-rate outage never breaks the country profile.
4. **How do you protect the API key?** It lives only in `.env` (excluded by `.gitignore`) and CI/hosting secrets, never in Git, and is restricted by allowed origins in the REST Countries dashboard.
5. **Why does the app cache the country list?** REST Countries' free plan allows 1,000 requests/month and permits 3-day caching. Caching once and searching locally keeps typical visits at 0 REST Countries requests.
6. **How does the theme avoid a white flash?** A tiny inline script runs in `<head>` before CSS loads, setting `data-theme="dark"` or `"light"` on `<html>` before first paint.
7. **What is an ES module?** A JavaScript file with explicit `import` and `export` statements, giving each file its own scope instead of polluting global variables.
8. **What does `aria-live="polite"` do?** It tells screen readers to announce updates (like "Showing 24 of 249 countries" or "Summary downloaded") when the user pauses, without interrupting them.
9. **Why normalize API data in `normalizeCountry()`?** It isolates the rest of the app from API schema quirks (like empty `alpha_3` codes or nested arrays), so if the API changes, only one function changes.
10. **How does swap work without a second API call?** Because `rate` is destination units per 1 home unit, `toDestination` multiplies (`amount * rate`) and `toHome` divides (`amount / rate`) using the same cached rate table.

## 8. Glossary
- **API:** A way for one program to request data from another over the internet.
- **Endpoint:** A specific URL on an API that returns one kind of data.
- **JSON:** The text data format APIs use to send structured objects and arrays.
- **Fetch:** The browser's built-in function for making network requests.
- **Promise / async / await:** JavaScript tools for handling asynchronous work without freezing the UI.
- **ES module:** A self-contained JavaScript file using `import` and `export`.
- **localStorage:** Browser key-value storage that persists across page reloads.
- **Cache:** A saved copy of data with an expiry time to avoid redundant network calls.
- **Debounce:** Waiting until a user pauses before running an expensive handler.
- **ARIA live region:** An HTML region whose text updates are announced by screen readers.
- **Design token:** A named CSS custom property (`--color-primary`) reused consistently.
- **Normalization:** Converting raw external data into the app's clean internal shape.
- **CORS / allowed origins:** Server/browser rules controlling which websites may call an API.
- **Contrast ratio:** A WCAG measure of text legibility against its background (4.5:1+ for normal text).
