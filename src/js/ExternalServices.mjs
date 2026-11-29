/**
 * ExternalServices.mjs — Owns all network requests (REST Countries v5 and ExchangeRate-API),
 * response normalization, caching, timeouts, and in-flight request deduplication.
 * Exports: ExternalServices, normalizeCountry, ApiError.
 */

import { CONFIG } from "./config.mjs";
import { getStorage, setStorage, isValidCode, sleep } from "./utils.mjs";

/**
 * Custom error carrying a normalized `kind` mapped to the app's error matrix.
 */
export class ApiError extends Error {
  /**
   * @param {string} message - developer-facing description (no secrets)
   * @param {string} kind - one of offline|timeout|unauthorized|forbidden|rate-limited|server|not-found|bad-data|unknown
   * @param {number} [status=0] - HTTP status code if available
   */
  constructor(message, kind = "unknown", status = 0) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }
}

function isHttpsUrl(value) {
  return typeof value === "string" && value.startsWith("https://");
}

/**
 * Converts a raw REST Countries v5 object into Travel Buddy's normalized Country shape.
 * Returns `null` if the entry lacks a usable alpha-3 code or common name.
 *
 * @param {object} raw
 * @returns {object|null}
 */
export function normalizeCountry(raw) {
  if (!raw || typeof raw !== "object") return null;

  const code = typeof raw.codes?.alpha_3 === "string"
    ? raw.codes.alpha_3.trim().toUpperCase()
    : "";
  const name = typeof raw.names?.common === "string" ? raw.names.common.trim() : "";

  if (!isValidCode(code) || !name) return null;

  const officialName = typeof raw.names?.official === "string" && raw.names.official.trim()
    ? raw.names.official.trim()
    : name;

  const capitals = Array.isArray(raw.capitals)
    ? raw.capitals
        .map((c) => (typeof c === "string" ? c : c?.name))
        .filter((s) => typeof s === "string" && s.trim())
        .map((s) => s.trim())
    : [];

  const region = typeof raw.region === "string" ? raw.region.trim() : "";
  const subregion = typeof raw.subregion === "string" ? raw.subregion.trim() : "";

  const popNum = Number(raw.population);
  const population = raw.population !== null && raw.population !== undefined && Number.isFinite(popNum) && popNum >= 0
    ? popNum
    : null;

  const currencies = Array.isArray(raw.currencies)
    ? raw.currencies
        .filter((c) => c && typeof c.code === "string" && c.code.trim())
        .map((c) => ({
          code: c.code.trim().toUpperCase(),
          name: typeof c.name === "string" && c.name.trim() ? c.name.trim() : c.code.trim().toUpperCase(),
          symbol: typeof c.symbol === "string" ? c.symbol.trim() : "",
        }))
    : [];

  const languages = Array.isArray(raw.languages)
    ? raw.languages
        .map((l) => (typeof l === "string" ? l : l?.name))
        .filter((s) => typeof s === "string" && s.trim())
        .map((s) => s.trim())
    : [];

  const png = raw.flag?.url_png;
  const svg = raw.flag?.url_svg;
  const flagUrl = isHttpsUrl(png) ? png : isHttpsUrl(svg) ? svg : "";

  const desc = typeof raw.flag?.description === "string" ? raw.flag.description.trim() : "";
  const flagAlt = desc && desc.length <= 120 ? desc : `Flag of ${name}`;

  const timezones = Array.isArray(raw.timezones)
    ? raw.timezones.filter((t) => typeof t === "string" && t.trim()).map((t) => t.trim())
    : [];

  return {
    code,
    name,
    officialName,
    capitals,
    region,
    subregion,
    population,
    currencies,
    languages,
    flagUrl,
    flagAlt,
    timezones,
  };
}

function isValidCountryList(data) {
  return (
    Array.isArray(data) &&
    data.length > 0 &&
    data.every((item) => item && typeof item.code === "string" && typeof item.name === "string")
  );
}

function mapHttpStatusToKind(status) {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not-found";
  if (status === 429) return "rate-limited";
  if (status >= 500 && status <= 599) return "server";
  return "unknown";
}

/**
 * Concept note — dependency injection:
 * Instead of hard-coding global `fetch`, `localStorage`, and `Date.now` inside the class,
 * we accept them as optional constructor parameters with sensible defaults. That lets our
 * unit tests pass fake implementations and test every error and cache path without a network.
 */
export class ExternalServices {
  /**
   * @param {object} [options]
   * @param {string} [options.apiKey]
   * @param {Function} [options.fetchImpl]
   * @param {Storage} [options.storage]
   * @param {Function} [options.now]
   * @param {Function} [options.onLine]
   * @param {Function} [options.sleepImpl]
   */
  constructor({
    apiKey = typeof import.meta !== "undefined" ? import.meta.env?.VITE_RESTCOUNTRIES_KEY : "",
    fetchImpl = typeof fetch !== "undefined" ? fetch.bind(globalThis) : null,
    storage = typeof window !== "undefined" ? window.localStorage : null,
    now = Date.now,
    onLine = () =>
      typeof navigator !== "undefined" && typeof navigator.onLine === "boolean"
        ? navigator.onLine
        : true,
    sleepImpl = sleep,
  } = {}) {
    this.apiKey = typeof apiKey === "string" ? apiKey.trim() : "";
    this.fetchImpl = fetchImpl;
    this.storage = storage;
    this.now = now;
    this.onLine = onLine;
    this.sleepImpl = sleepImpl;
    /**
     * Concept note — in-flight request deduplication:
     * If two parts of the UI request the same resource at the exact same time, we store
     * the active Promise in this Map and return it to both callers instead of firing two requests.
     */
    this.#inFlight = new Map();
  }

  #inFlight;

  async #requestJson(url, { headers = {}, timeoutMs = CONFIG.restCountries.timeoutMs, allowServerRetry = true } = {}) {
    if (!this.onLine()) {
      throw new ApiError("Browser is offline", "offline", 0);
    }

    const attempt = async () => {
      const controller = new AbortController();
      const timerId = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await this.fetchImpl(url, {
          headers,
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new ApiError(
            `HTTP ${response.status}`,
            mapHttpStatusToKind(response.status),
            response.status,
          );
        }

        try {
          return await response.json();
        } catch {
          throw new ApiError("Invalid JSON response", "bad-data", response.status);
        }
      } catch (err) {
        if (err instanceof ApiError) throw err;
        if (err?.name === "AbortError") {
          throw new ApiError("Request timed out", "timeout", 0);
        }
        throw new ApiError(err?.message || "Network error", "offline", 0);
      } finally {
        clearTimeout(timerId);
      }
    };

    try {
      return await attempt();
    } catch (err) {
      if (allowServerRetry && err instanceof ApiError && err.kind === "server") {
        await this.sleepImpl(2000);
        return attempt();
      }
      throw err;
    }
  }

  #readCountriesCache() {
    const cached = getStorage(CONFIG.cache.countriesKey, null, this.storage);
    if (
      !cached ||
      cached.version !== CONFIG.cache.schemaVersion ||
      typeof cached.savedAt !== "number" ||
      !isValidCountryList(cached.data)
    ) {
      return null;
    }
    return cached;
  }

  /**
   * Loads all countries, returning a fresh 3-day cache when available or paging REST Countries v5.
   * @param {{ forceRefresh?: boolean }} [options]
   * @returns {Promise<{ countries: object[], fromCache: boolean, stale: boolean }>}
   */
  async getAllCountries({ forceRefresh = false } = {}) {
    const cached = this.#readCountriesCache();
    const isFresh = cached && this.now() - cached.savedAt < CONFIG.cache.countriesMaxAgeMs;

    if (!forceRefresh && isFresh) {
      return { countries: cached.data, fromCache: true, stale: false };
    }

    const key = "countries:all";
    if (this.#inFlight.has(key)) {
      return this.#inFlight.get(key);
    }

    const task = (async () => {
      try {
        if (!this.apiKey) {
          throw new ApiError("Missing REST Countries API key", "unauthorized", 401);
        }

        const headers = {
          Authorization: `Bearer ${this.apiKey}`,
          Accept: "application/json",
        };
        const collected = [];
        let offset = 0;

        for (let page = 0; page < CONFIG.restCountries.maxPages; page += 1) {
          const url =
            `${CONFIG.restCountries.baseUrl}?response_fields=${CONFIG.restCountries.listFields}` +
            `&limit=${CONFIG.restCountries.pageSize}&offset=${offset}`;
          const json = await this.#requestJson(url, { headers });
          const objects = json?.data?.objects;
          if (!Array.isArray(objects)) {
            throw new ApiError("Unexpected country list shape", "bad-data", 200);
          }

          for (const raw of objects) {
            const normalized = normalizeCountry(raw);
            if (normalized) collected.push(normalized);
          }

          if (!json?.data?.meta?.more) break;
          offset += CONFIG.restCountries.pageSize;
        }

        if (collected.length === 0) {
          throw new ApiError("No valid countries received", "bad-data", 200);
        }

        setStorage(
          CONFIG.cache.countriesKey,
          {
            version: CONFIG.cache.schemaVersion,
            savedAt: this.now(),
            data: collected,
          },
          this.storage,
        );

        return { countries: collected, fromCache: false, stale: false };
      } catch (err) {
        if (cached) {
          return { countries: cached.data, fromCache: true, stale: true, error: err };
        }
        throw err;
      }
    })();

    this.#inFlight.set(key, task);
    try {
      return await task;
    } finally {
      this.#inFlight.delete(key);
    }
  }

  /**
   * Looks up one country by alpha-3 code, preferring the cached list and falling back to a single API call.
   * @param {string} code
   * @returns {Promise<{ country: object, fromCache: boolean }>}
   */
  async getCountryByCode(code) {
    const normalizedCode = typeof code === "string" ? code.trim().toUpperCase() : "";
    if (!isValidCode(normalizedCode)) {
      throw new ApiError("Invalid country code", "not-found", 404);
    }

    const cached = this.#readCountriesCache();
    if (cached) {
      const match = cached.data.find((c) => c.code === normalizedCode);
      if (match) {
        return { country: match, fromCache: true };
      }
    }

    const key = `country:${normalizedCode}`;
    if (this.#inFlight.has(key)) {
      return this.#inFlight.get(key);
    }

    const task = (async () => {
      if (!this.apiKey) {
        throw new ApiError("Missing REST Countries API key", "unauthorized", 401);
      }
      const url =
        `${CONFIG.restCountries.baseUrl}/codes.alpha_3/${normalizedCode}` +
        `?response_fields=${CONFIG.restCountries.listFields}`;
      const json = await this.#requestJson(url, {
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          Accept: "application/json",
        },
      });

      const raw = json?.data?.objects?.[0];
      const country = normalizeCountry(raw);
      if (!country) {
        throw new ApiError("Country not found", "not-found", 404);
      }
      return { country, fromCache: false };
    })();

    this.#inFlight.set(key, task);
    try {
      return await task;
    } finally {
      this.#inFlight.delete(key);
    }
  }

  #readRatesCache() {
    const cached = getStorage(CONFIG.cache.ratesKey, null, this.storage);
    if (
      !cached ||
      cached.version !== CONFIG.cache.schemaVersion ||
      typeof cached.bases !== "object" ||
      cached.bases === null
    ) {
      return { version: CONFIG.cache.schemaVersion, bases: {} };
    }
    return cached;
  }

  /**
   * Loads daily exchange rates for `baseCurrency`, caching up to 5 bases and respecting rate limits.
   * @param {string} [baseCurrency="USD"]
   * @returns {Promise<{ base: string, rates: object, updatedAt: number, nextUpdateAt: number, fromCache: boolean, stale: boolean }>}
   */
  async getExchangeRates(baseCurrency = CONFIG.ui.defaultHomeCurrency) {
    const base = typeof baseCurrency === "string" ? baseCurrency.trim().toUpperCase() : "USD";
    if (!isValidCode(base)) {
      throw new ApiError("Invalid currency code", "bad-data", 400);
    }

    const store = this.#readRatesCache();
    const entry = store.bases[base];
    const nowMs = this.now();

    if (entry && typeof entry.savedAt === "number" && entry.rates && typeof entry.rates === "object") {
      const withinMinRefresh = nowMs - entry.savedAt < CONFIG.exchangeRates.minRefreshMs;
      const beforeNextUpdate = typeof entry.nextUpdateAt === "number" && nowMs < entry.nextUpdateAt;
      if (withinMinRefresh || beforeNextUpdate) {
        return {
          base,
          rates: entry.rates,
          updatedAt: entry.updatedAt || entry.savedAt,
          nextUpdateAt: entry.nextUpdateAt || entry.savedAt + CONFIG.exchangeRates.minRefreshMs,
          fromCache: true,
          stale: false,
        };
      }
    }

    const key = `rates:${base}`;
    if (this.#inFlight.has(key)) {
      return this.#inFlight.get(key);
    }

    const task = (async () => {
      try {
        const url = `${CONFIG.exchangeRates.baseUrl}/${base}`;
        const json = await this.#requestJson(url, {
          timeoutMs: CONFIG.exchangeRates.timeoutMs,
          allowServerRetry: true,
        });

        if (json?.result !== "success" || !json?.rates || typeof json.rates !== "object") {
          throw new ApiError("ExchangeRate-API returned an error", "bad-data", 200);
        }

        const updatedAt = typeof json.time_last_update_unix === "number"
          ? json.time_last_update_unix * 1000
          : this.now();
        const nextUpdateAt = typeof json.time_next_update_unix === "number"
          ? json.time_next_update_unix * 1000
          : this.now() + CONFIG.exchangeRates.minRefreshMs;

        const nextStore = this.#readRatesCache();
        nextStore.bases[base] = {
          savedAt: this.now(),
          updatedAt,
          nextUpdateAt,
          rates: json.rates,
        };

        // Keep at most 5 bases; drop oldest if exceeded
        const baseKeys = Object.keys(nextStore.bases);
        if (baseKeys.length > CONFIG.exchangeRates.maxCachedBases) {
          baseKeys.sort((a, b) => (nextStore.bases[a].savedAt || 0) - (nextStore.bases[b].savedAt || 0));
          while (baseKeys.length > CONFIG.exchangeRates.maxCachedBases) {
            const oldest = baseKeys.shift();
            delete nextStore.bases[oldest];
          }
        }

        setStorage(CONFIG.cache.ratesKey, nextStore, this.storage);

        return {
          base,
          rates: json.rates,
          updatedAt,
          nextUpdateAt,
          fromCache: false,
          stale: false,
        };
      } catch (err) {
        if (entry && entry.rates) {
          return {
            base,
            rates: entry.rates,
            updatedAt: entry.updatedAt || entry.savedAt,
            nextUpdateAt: entry.nextUpdateAt || 0,
            fromCache: true,
            stale: true,
            error: err,
          };
        }
        throw err;
      }
    })();

    this.#inFlight.set(key, task);
    try {
      return await task;
    } finally {
      this.#inFlight.delete(key);
    }
  }
}
