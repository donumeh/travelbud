# Architectural Decisions

## 2026-11-29 — Vite as a dev-only build tool
- **Decision:** Use Vite (`devDependencies` only) for the local dev server, multi-page production bundling, and `VITE_RESTCOUNTRIES_KEY` environment variable injection.
- **Alternatives considered:** Plain static server with no bundler.
- **Reason:** Approved in the course proposal; Vite ships zero runtime framework code, minifies HTML/CSS/JS to help stay under the 500 kB page-weight budget, and keeps the API key out of committed source files.

## 2026-11-29 — Single sectioned stylesheet (`src/css/style.css`)
- **Decision:** Use one `src/css/style.css` file organized into clear sections (tokens, base, layout, components, animations, reduced motion) without CSS nesting.
- **Alternatives considered:** Multiple separate CSS files linked in `<head>` or `@import`ed.
- **Reason:** Matches the proposal's single `style.css`, avoids extra HTTP requests, and avoids CSS nesting issues in the W3C CSS validator.

## 2026-11-29 — Module file naming
- **Decision:** Keep `ExternalServices.mjs`, `CountryDetails.mjs`, `CurrencyConverter.mjs`, and `utils.mjs` with their proposal casing; keep all folders and all other files lowercase without spaces.
- **Alternatives considered:** Lowercasing every `.mjs` file.
- **Reason:** Matches the approved course proposal while adhering to the frontend standards for all new files (`config.mjs`, `favorites.mjs`, `theme.mjs`, `ui.mjs`, `icons.mjs`, `export.mjs`).

## 2026-11-29 — Dual deployment support (GitHub Pages + Netlify)
- **Decision:** Configure `vite.config.js` with `base: process.env.VITE_BASE || "/"` so the same codebase builds for both Netlify (`/`) and GitHub Pages (`/<repo>/`).
- **Alternatives considered:** Hardcoding a single host's base path.
- **Reason:** The student plans to deploy on both GitHub Pages and Netlify.
