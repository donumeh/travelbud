/**
 * utils.mjs — Shared pure helpers for DOM queries, storage, formatting, debouncing,
 * country filtering/sorting, and input parsing.
 * Exports: qs, qsa, debounce, getParam, getStorage, setStorage, removeStorage,
 * formatCompact, formatNumber, formatMoney, parseAmount, isValidCode,
 * escapeHtml, clamp, sleep, slugify, normalizeSearchText, filterCountries, sortCountries.
 */

const MAX_AMOUNT = 1e12;
const nameCollator = new Intl.Collator("en", { sensitivity: "base" });

/**
 * Selects the first element matching `selector` within `parent`.
 * @param {string} selector - CSS selector
 * @param {ParentNode} [parent=document] - root node to search
 * @returns {Element|null}
 */
export function qs(selector, parent = document) {
  return parent.querySelector(selector);
}

/**
 * Selects all elements matching `selector` within `parent` as a real Array.
 * @param {string} selector - CSS selector
 * @param {ParentNode} [parent=document] - root node to search
 * @returns {Element[]}
 */
export function qsa(selector, parent = document) {
  return Array.from(parent.querySelectorAll(selector));
}

/**
 * Concept note — debounce:
 * When a user types, the "input" event fires on every keystroke. A debounced
 * function waits until the user pauses for `delay` milliseconds before it runs,
 * so we do the work once instead of once per key.
 *
 * @param {Function} fn - function to invoke after the pause
 * @param {number} delay - wait time in milliseconds
 * @returns {Function} wrapped function with a `.cancel()` method
 */
export function debounce(fn, delay) {
  let timerId = null;
  const wrapped = (...args) => {
    clearTimeout(timerId);
    timerId = setTimeout(() => fn(...args), delay);
  };
  wrapped.cancel = () => clearTimeout(timerId);
  return wrapped;
}

/**
 * Reads a single query parameter from a URL search string.
 * @param {string} name - parameter key
 * @param {string} [search] - query string (defaults to window.location.search)
 * @returns {string|null}
 */
export function getParam(name, search = typeof window !== "undefined" ? window.location.search : "") {
  const params = new URLSearchParams(search);
  return params.get(name);
}

function resolveStorage(storage) {
  if (storage) return storage;
  return typeof window !== "undefined" ? window.localStorage : null;
}

/**
 * Safely reads and parses JSON from localStorage.
 * @param {string} key
 * @param {*} fallback - returned if key is missing, blocked, or invalid JSON
 * @param {Storage} [storage] - optional storage implementation for testing
 * @returns {*}
 */
export function getStorage(key, fallback, storage) {
  try {
    const store = resolveStorage(storage);
    if (!store) return fallback;
    const raw = store.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * Safely serializes and writes a value to localStorage.
 * @param {string} key
 * @param {*} value
 * @param {Storage} [storage] - optional storage implementation for testing
 * @returns {boolean} true if written, false if storage failed or is unavailable
 */
export function setStorage(key, value, storage) {
  try {
    const store = resolveStorage(storage);
    if (!store) return false;
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/**
 * Safely removes a key from localStorage.
 * @param {string} key
 * @param {Storage} [storage]
 * @returns {boolean}
 */
export function removeStorage(key, storage) {
  try {
    const store = resolveStorage(storage);
    if (!store) return false;
    store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/**
 * Formats large numbers compactly (e.g. 125000000 -> "125M").
 * @param {number|null|undefined} n
 * @returns {string}
 */
export function formatCompact(n) {
  if (!Number.isFinite(n)) return "";
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n);
}

/**
 * Formats a finite number using locale separators.
 * @param {number} n
 * @param {Intl.NumberFormatOptions} [options]
 * @returns {string}
 */
export function formatNumber(n, options = {}) {
  if (!Number.isFinite(n)) return "";
  return new Intl.NumberFormat("en", options).format(n);
}

/**
 * Formats a monetary value with a currency code, adapting decimals to magnitude.
 * Falls back to "<number> <CODE>" if Intl rejects an unfamiliar code.
 * @param {number} n
 * @param {string} code - 3-letter currency code
 * @returns {string}
 */
export function formatMoney(n, code) {
  if (!Number.isFinite(n)) return "";
  const abs = Math.abs(n);
  let maximumFractionDigits = 2;
  let minimumFractionDigits = 2;

  if (abs >= 1000) {
    maximumFractionDigits = 0;
    minimumFractionDigits = 0;
  } else if (abs > 0 && abs < 0.01) {
    maximumFractionDigits = 4;
    minimumFractionDigits = 2;
  }

  const upperCode = typeof code === "string" ? code.trim().toUpperCase() : "";
  if (/^[A-Z]{3}$/.test(upperCode)) {
    try {
      const formatted = new Intl.NumberFormat("en", {
        minimumFractionDigits,
        maximumFractionDigits,
      }).format(n);
      return `${formatted} ${upperCode}`;
    } catch {
      // Fallback below
    }
  }
  const num = new Intl.NumberFormat("en", {
    minimumFractionDigits,
    maximumFractionDigits,
  }).format(n);
  return upperCode ? `${num} ${upperCode}` : num;
}

/**
 * Parses user-entered numeric text (allowing commas) into a non-negative finite number.
 * @param {string|number} text
 * @returns {number|null}
 */
export function parseAmount(text) {
  if (typeof text === "number") {
    return Number.isFinite(text) && text >= 0 && text <= MAX_AMOUNT ? text : null;
  }
  if (typeof text !== "string") return null;
  const cleaned = text.trim().replaceAll(",", "");
  if (!cleaned) return null;
  // Reject non-numeric strings, scientific notation tricks, or Infinity
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > MAX_AMOUNT) return null;
  return num;
}

/**
 * Checks whether a string is a valid 3-letter uppercase ISO code.
 * @param {string} code
 * @returns {boolean}
 */
export function isValidCode(code) {
  return typeof code === "string" && /^[A-Z]{3}$/.test(code);
}

/**
 * Escapes HTML special characters for safe interpolation when needed.
 * @param {string} text
 * @returns {string}
 */
export function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Clamps `n` between `min` and `max`.
 * @param {number} n
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(n, min, max) {
  return Math.min(Math.max(n, min), max);
}

/**
 * Promise-based delay helper.
 * @param {number} ms
 * @returns {Promise<void>}
 */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Converts a country name into a safe, lowercase filename slug.
 * @param {string} text
 * @returns {string}
 */
export function slugify(text) {
  return String(text || "destination")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "destination";
}

/**
 * Normalizes text for accent-insensitive, case-insensitive local search.
 * @param {string} text
 * @returns {string}
 */
export function normalizeSearchText(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Filters normalized countries locally by search query and region.
 * Matches common name, official name, and capitals without RegExp.
 * @param {Array} list
 * @param {{ query?: string, region?: string }} filters
 * @returns {Array}
 */
export function filterCountries(list, { query = "", region = "all" } = {}) {
  const normQuery = normalizeSearchText(query);
  return list.filter((country) => {
    if (region && region !== "all" && country.region !== region) {
      return false;
    }
    if (!normQuery) return true;
    const common = normalizeSearchText(country.name);
    const official = normalizeSearchText(country.officialName);
    const capitals = (country.capitals || []).map(normalizeSearchText);
    return (
      common.includes(normQuery) ||
      official.includes(normQuery) ||
      capitals.some((cap) => cap.includes(normQuery))
    );
  });
}

/**
 * Returns a new sorted array of countries without mutating the input.
 * When `query` is provided with name sorting, starts-with matches rank first.
 * @param {Array} list
 * @param {"name-asc"|"population-desc"} sort
 * @param {string} [query=""]
 * @returns {Array}
 */
export function sortCountries(list, sort = "name-asc", query = "") {
  const normQuery = normalizeSearchText(query);
  const copy = [...list];

  copy.sort((a, b) => {
    if (sort === "population-desc") {
      const popA = Number.isFinite(a.population) ? a.population : -1;
      const popB = Number.isFinite(b.population) ? b.population : -1;
      if (popB !== popA) return popB - popA;
      return nameCollator.compare(a.name, b.name);
    }

    if (normQuery) {
      const aStarts = normalizeSearchText(a.name).startsWith(normQuery);
      const bStarts = normalizeSearchText(b.name).startsWith(normQuery);
      if (aStarts !== bStarts) return aStarts ? -1 : 1;
    }
    return nameCollator.compare(a.name, b.name);
  });

  return copy;
}
