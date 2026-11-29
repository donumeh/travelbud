# Travel Buddy

Travel Buddy is a responsive, accessible web application that helps travelers research a destination country, convert currencies using live daily exchange rates, and plan a trip budget in one place.

**Live site (Netlify):** https://travelbuddy-emu.netlify.app/
**Source code:** https://github.com/donumeh/travelbud
**Trello board:** https://trello.com/b/qzxVWQ99/travel-buddy-final-project

## Features
1. **Search destinations** locally by country name or capital (debounced, accent-insensitive).
2. **Filter by region** using regions dynamically extracted from the dataset.
3. **Sort results** by name (A–Z) or population (high to low), with 24-card pagination.
4. **Country profile** (`details.html`) showing flag, names, capital, region, subregion, population, languages, currencies, and timezones.
5. **Live currency converter** with swap direction, multiple-currency support, and smart decimal formatting.
6. **Trip budget calculator** computing daily and total trip costs in both home and destination currencies.
7. **Save favorite destinations** (with optional budgets) to `localStorage`, synced across tabs.
8. **Remove saved destinations** from the desktop panel or mobile Favorites view.
9. **Dark / light theme toggle** following system preference on first visit and persisting user choice.
10. **Export budget summary** as a downloadable `.txt` or `.csv` file.

## Technology
HTML, CSS, and vanilla JavaScript (ES modules). Vite is used only as a development and build tool. ESLint checks the code. No JavaScript frameworks or libraries are used in the application code.

## APIs
- **REST Countries v5** (requires a free API key): country data and flags.
- **ExchangeRate-API** open access (no key): daily exchange rates. [Rates By Exchange Rate API](https://www.exchangerate-api.com)

## Getting started
1. Install Node.js (current LTS) and Git.
2. Clone the repository and run `npm install`.
3. Create a free REST Countries API key at https://restcountries.com/sign-up.
4. Copy `.env.example` to `.env` and set `VITE_RESTCOUNTRIES_KEY=<your key>`.
5. In the key's settings, add `localhost` to the allowed origins.
6. Run `npm run dev` and open the address it prints.

## Scripts
- `npm run dev` — start local Vite dev server
- `npm run build` — build production bundle into `dist/`
- `npm run preview` — preview production build locally
- `npm run lint` — run ESLint across the codebase
- `npm test` — run Node unit tests in `tests/`

## How the app protects the API quota
The app loads the full country list once (three paged requests of 100) using `response_fields` dot-paths and caches it in `localStorage` for up to 3 days. All search, region filtering, and sorting run locally on that cached array with zero extra API calls. Exchange rates are cached per base currency for at least 1 hour (or until `time_next_update_unix`), and concurrent requests are deduplicated in memory.

## Security notes
- `.env` is excluded from Git via `.gitignore`; `.env.example` contains only a placeholder.
- Because this is a frontend-only app, the key is included in the built bundle; mitigate this by restricting allowed origins (`localhost`, `<user>.github.io`, and your Netlify domain) in the REST Countries dashboard.
- All API data is rendered with `textContent` (never `innerHTML`), and flag URLs are validated to start with `https://`.

## Deployment
- **GitHub Pages:** Enable Pages → GitHub Actions in repository settings, add repository secret `VITE_RESTCOUNTRIES_KEY`, and push to `main` (`.github/workflows/deploy.yml` sets `VITE_BASE=/travelbud/`).
- **Netlify:** Connect the repo (`npm run build`, publish `dist/`), set `VITE_RESTCOUNTRIES_KEY` in Site Environment Variables, and deploy (`netlify.toml` is included).

## Credits
Country data: REST Countries. Exchange rates: [Rates By Exchange Rate API](https://www.exchangerate-api.com). Icons: simple hand-drawn SVG in the style of the Feather icon set (MIT). Fonts: Montserrat and Open Sans (SIL Open Font License) via Google Fonts.

## AI assistance
See [docs/ai-use.md](docs/ai-use.md).
