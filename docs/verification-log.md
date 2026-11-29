# Verification Log

## 2026-11-29 — Local tooling versions (Node, npm, Git, Vite, ESLint)
- Source checked: Local CLI (`node --version`, `npm --version`, `git --version`) and npm registry (`npm view`)
- Claim from the instructions: Node.js LTS and Git installed; verify current Vite and ESLint versions and Node engine requirements.
- Result: CONFIRMED
- Evidence: `node` v26.13.0, `npm` 11.20.0, `git` 2.56.0.windows.4; `vite` 8.4.0 (`engines.node: ^20.19.0 || >=22.12.0`); `eslint` 10.16.0, `@eslint/js` 10.0.1, `globals` 17.14.0.
- Action taken: Proceed with Vite 8.4.0 and ESLint 10.16.0 flat config (`eslint.config.js`).

## 2026-11-29 — Course requirement pages
- Source checked:
  - https://byui-cse.github.io/wdd330-ww-course/week07/final-project-requirements.html
  - https://byui-cse.github.io/cse-ww-program/student/dev-standards.html
  - https://byui-cse.github.io/cse-ww-program/student/ai-policy.html
- Claim from the instructions: Vanilla HTML/CSS/JS only (no JS frameworks/libraries), 2+ external APIs, static + dynamic markup, CSS animation, ESLint-clean, valid HTML/CSS, accessibility, < 500 kB page weight, no console output in production, AI disclosure.
- Result: CONFIRMED
- Evidence: All three pages returned HTTP 200 with expected titles (`WDD 330 | Final Project Requirements`, `BYU-Idaho | Software Development | Web Frontend Development Standards`, `BYU-Idaho | Software Development | AI Policy`).
- Action taken: Enforce all checklist items across every phase.

## 2026-11-29 — REST Countries v5 API (list, single country, response_fields, flags)
- Source checked: Live requests to `https://api.restcountries.com/countries/v5`
- Claim from the instructions: Base URL `https://api.restcountries.com/countries/v5`, `Authorization: Bearer <key>`, paged `limit=100&offset=0`, `data.objects` and `data.meta.more`, `response_fields` dot-paths, flag URLs.
- Result: DIFFERENT (minor schema details)
- Evidence:
  - List endpoint returned HTTP 200 with `data.objects` and `data.meta` (`total: 254`, `limit`, `offset`, `more: true`).
  - Some entries (e.g., Abkhazia) have empty strings for `codes.alpha_3`, `flag.url_png`, and `flag.url_svg`.
  - Single-country endpoint `/countries/v5/codes.alpha_3/JPN` returned HTTP 200 with `data.objects: [ ... ]` (an array inside `data.objects`, not a bare object in `data`).
  - Dot-paths in `response_fields` (e.g. `names.common,names.official,codes.alpha_3`) work and strip heavy `translations` / `native` fields.
  - `flag.url_png` uses `https://flags.restcountries.com/v5/w640/<cc>.png` (not `w320`), and `flag.url_svg` uses `https://flags.restcountries.com/v5/svg/<cc>.svg`.
- Action taken: `normalizeCountry()` will return `null` when `codes.alpha_3` or `names.common` is empty; `getCountryByCode()` will read `data.objects[0]`; `config.mjs` will use dot-paths in `response_fields` to minimize payload size.

## 2026-11-29 — ExchangeRate-API (open access)
- Source checked: Live request to `https://open.er-api.com/v6/latest/USD`
- Claim from the instructions: No key required; fields `result`, `provider`, `documentation`, `terms_of_use`, `time_last_update_unix`, `time_last_update_utc`, `time_next_update_unix`, `time_next_update_utc`, `time_eol_unix`, `base_code`, `rates`; attribution text `"Rates By Exchange Rate API"`.
- Result: CONFIRMED
- Evidence: HTTP 200, `result: "success"`, `base_code: "USD"`, `time_eol_unix: 0`, 166 currency codes in `rates` (including `JPY: 159.521535`), all documented keys present.
- Action taken: Cache rates per base currency respecting `time_next_update_unix` and a 1-hour minimum refresh interval; include required attribution link in both page footers.

## 2026-11-29 — REST Countries v5 CORS Allowed Origins at localhost
- Source checked: Live request to `https://api.restcountries.com/countries/v5?limit=1&offset=0` with `Origin: http://localhost:5173`
- Claim from the instructions: Browser requests require `localhost` (hostname only) in the key's Allowed Origins setting.
- Result: CONFIRMED
- Evidence: Returned HTTP 403 with `{"errors":[{"message":"Origin localhost is not allowed for this API key. Add it to this key's CORS allowed origins in the dashboard: https://restcountries.com/api-keys","code":"general.origin_not_allowed"}]}`.
- Action taken: Instructed student to add `localhost` (and later `donumeh.github.io` and Netlify domain) to Allowed Origins at https://restcountries.com/api-keys.
