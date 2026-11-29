/**
 * favorites.mjs — Manages saved destination trips in localStorage with a 50-item cap,
 * subscriber notifications, and cross-tab synchronization via the `storage` event.
 * Exports: Favorites.
 */

import { CONFIG } from "./config.mjs";
import { getStorage, setStorage, isValidCode } from "./utils.mjs";

function isValidFavoriteItem(item) {
  return (
    item &&
    typeof item === "object" &&
    isValidCode(item.code) &&
    typeof item.name === "string" &&
    item.name.trim().length > 0
  );
}

/**
 * Manages the user's saved destinations and optional trip budgets.
 */
export class Favorites {
  /**
   * @param {{ storage?: Storage, key?: string, maxItems?: number }} [options]
   */
  constructor({
    storage = typeof window !== "undefined" ? window.localStorage : null,
    key = CONFIG.storage.favoritesKey,
    maxItems = CONFIG.ui.maxFavorites,
  } = {}) {
    this.storage = storage;
    this.key = key;
    this.maxItems = maxItems;
    this.storageFailed = false;
    this.#listeners = new Set();
    this.#items = this.#load();

    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("storage", (event) => {
        if (event.key === this.key) {
          this.#items = this.#load();
          this.#notify({ type: "sync" });
        }
      });
    }
  }

  #items;
  #listeners;

  #load() {
    const raw = getStorage(this.key, null, this.storage);
    if (!raw || raw.version !== CONFIG.cache.schemaVersion || !Array.isArray(raw.items)) {
      return [];
    }
    return raw.items.filter(isValidFavoriteItem);
  }

  #persist() {
    const ok = setStorage(
      this.key,
      { version: CONFIG.cache.schemaVersion, items: this.#items },
      this.storage,
    );
    if (!ok) this.storageFailed = true;
    return ok;
  }

  #notify(detail) {
    const snapshot = this.list();
    for (const listener of this.#listeners) {
      listener(snapshot, detail);
    }
  }

  /**
   * Returns a shallow copy of saved favorites, newest first.
   * @returns {object[]}
   */
  list() {
    return this.#items.map((item) => ({ ...item }));
  }

  /**
   * Checks if a country code is already saved.
   * @param {string} code
   * @returns {boolean}
   */
  has(code) {
    const upper = typeof code === "string" ? code.trim().toUpperCase() : "";
    return this.#items.some((item) => item.code === upper);
  }

  /**
   * Number of saved destinations.
   * @returns {number}
   */
  get count() {
    return this.#items.length;
  }

  /**
   * Adds a destination to favorites. Returns `false` if duplicate, invalid, or at the 50-item cap.
   * @param {object} entry - `{ code, name, flagUrl, flagAlt, budget? }`
   * @returns {boolean}
   */
  add(entry) {
    if (!isValidFavoriteItem(entry)) return false;
    const code = entry.code.trim().toUpperCase();
    if (this.has(code)) return false;
    if (this.#items.length >= this.maxItems) return false;

    const record = {
      code,
      name: entry.name.trim(),
      flagUrl: typeof entry.flagUrl === "string" ? entry.flagUrl : "",
      flagAlt: typeof entry.flagAlt === "string" && entry.flagAlt ? entry.flagAlt : `Flag of ${entry.name.trim()}`,
      savedAt: Date.now(),
    };
    if (entry.budget && typeof entry.budget === "object") {
      record.budget = { ...entry.budget };
    }

    this.#items = [record, ...this.#items];
    this.#persist();
    this.#notify({ type: "add", code });
    return true;
  }

  /**
   * Removes a destination by alpha-3 code.
   * @param {string} code
   * @returns {boolean}
   */
  remove(code) {
    const upper = typeof code === "string" ? code.trim().toUpperCase() : "";
    const next = this.#items.filter((item) => item.code !== upper);
    if (next.length === this.#items.length) return false;
    this.#items = next;
    this.#persist();
    this.#notify({ type: "remove", code: upper });
    return true;
  }

  /**
   * Attaches or updates a saved budget on an existing favorite.
   * @param {string} code
   * @param {object} budget
   * @returns {boolean}
   */
  updateBudget(code, budget) {
    const upper = typeof code === "string" ? code.trim().toUpperCase() : "";
    const idx = this.#items.findIndex((item) => item.code === upper);
    if (idx === -1) return false;
    this.#items[idx] = { ...this.#items[idx], budget: { ...budget } };
    this.#persist();
    this.#notify({ type: "update", code: upper });
    return true;
  }

  /**
   * Subscribes to changes in the favorites list. Returns an unsubscribe function.
   * @param {(items: object[], detail: object) => void} listener
   * @returns {() => void}
   */
  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}
