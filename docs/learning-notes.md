# Learning Notes

## Phase 0 & Phase 1 — Setup, Verification, and Tooling
- **API verification:** Testing live endpoints before writing code caught real differences (REST Countries v5 wraps single-country lookups in `data.objects[0]`, some entries have empty `alpha_3` codes, and dot-paths in `response_fields` shrink payload size).
- **Dev dependencies vs runtime dependencies:** Vite and ESLint live in `devDependencies` so they help build and lint the project locally without shipping any third-party JavaScript library to the browser.
- **Environment variables (`.env`):** Secrets like `VITE_RESTCOUNTRIES_KEY` stay in `.env` (excluded by `.gitignore`) and are injected at build time, never committed to Git.
- **ESLint flat config:** ESLint 10 uses `eslint.config.js` to enforce `no-console`, `no-unused-vars`, `eqeqeq`, and `prefer-const`.

## Phases 2–11 — Architecture, APIs, UI, and Accessibility
- **Dependency injection & unit testing:** Passing `fetchImpl`, `storage`, and `now` into `ExternalServices` lets us test caching, 5xx retries, and 429 rate-limit handling with Node's built-in `node --test` runner.
- **`Promise.allSettled`:** Running the country lookup and exchange-rate lookup independently ensures an exchange-rate error never hides the country profile.
- **Debouncing & local filtering:** Accent-insensitive filtering (`String.prototype.normalize("NFD")`) and `Intl.Collator` sorting run in memory with zero extra API requests.
- **Accessibility & security:** `textContent` prevents XSS from API data, `aria-live="polite"` announces dynamic results, CSS custom properties power light/dark themes without a flash, and `prefers-reduced-motion` disables animations when requested.
