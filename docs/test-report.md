# Test Report

Date: 2026-11-29 | Tester: AI agent + Emeka MacDonald Umeh

## Automated Checks
- `npm run lint`: **PASS** (0 errors, 0 warnings)
- `npm test`: **PASS** (21 passed, 0 failed across `tests/utils.test.mjs`, `tests/normalize.test.mjs`, `tests/favorites.test.mjs`, `tests/converter.test.mjs`)
- `npm run build`: **PASS** (`dist/index.html` 9.15 kB / 2.82 kB gzip; `dist/details.html` 7.55 kB / 2.35 kB gzip; CSS 4.24 kB gzip; JS 15.55 kB gzip)
- Production `console.*` check: **PASS** (0 `console.` calls in `src/`)

## Manual Browser & Validator Checks (Student to Complete on Live/Local Preview)
- [ ] Run `npm run dev` and verify `index.html` and `details.html?code=JPN` load live data.
- [ ] Verify W3C HTML Validator (https://validator.w3.org/) on `dist/index.html` and `dist/details.html`.
- [ ] Verify W3C CSS Validator (https://jigsaw.w3.org/css-validator/) on `src/css/style.css`.
- [ ] Run Chrome DevTools Lighthouse (Accessibility, Best Practices, SEO, Performance) in light and dark themes.
- [ ] Verify Network panel cold-cache transferred size is under 500 kB per page.
- [ ] Verify keyboard-only navigation, 200% zoom, and 320 px mobile width (no horizontal scroll).
