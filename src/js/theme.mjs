/**
 * theme.mjs — Manages the light/dark theme toggle, system preference fallback,
 * persistence in localStorage, and post-paint transition activation.
 * Exports: initTheme, getTheme, setTheme, toggleTheme.
 */

import { CONFIG } from "./config.mjs";
import { getStorage, setStorage } from "./utils.mjs";

/**
 * Returns the active theme ("light" or "dark").
 * @returns {"light"|"dark"}
 */
export function getTheme() {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

/**
 * Applies `theme` to `<html>` and syncs the toggle button's `aria-pressed`.
 * @param {"light"|"dark"} theme
 * @param {{ persist?: boolean, button?: HTMLButtonElement|null }} [options]
 */
export function setTheme(theme, { persist = true, button = null } = {}) {
  const next = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", next);
  if (button) {
    button.setAttribute("aria-pressed", String(next === "dark"));
  }
  if (persist) {
    setStorage(CONFIG.storage.themeKey, next);
  }
}

/**
 * Toggles between light and dark themes and persists the user's explicit choice.
 * @param {HTMLButtonElement|null} [button]
 * @returns {"light"|"dark"}
 */
export function toggleTheme(button = null) {
  const next = getTheme() === "dark" ? "light" : "dark";
  setTheme(next, { persist: true, button });
  return next;
}

/**
 * Wires the theme toggle button and listens for OS theme changes when no explicit choice is saved.
 * @param {HTMLButtonElement|null} button
 */
export function initTheme(button) {
  setTheme(getTheme(), { persist: false, button });

  if (button) {
    button.addEventListener("click", () => toggleTheme(button));
  }

  /**
   * Concept note — matchMedia("(prefers-color-scheme: dark)"):
   * Lets us detect the user's OS-level dark/light preference and react if it changes
   * while the page is open, as long as the user hasn't manually overridden it.
   */
  if (typeof window.matchMedia === "function") {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event) => {
      const explicit = getStorage(CONFIG.storage.themeKey, null);
      if (!explicit) {
        setTheme(event.matches ? "dark" : "light", { persist: false, button });
      }
    };
    media.addEventListener("change", onChange);
  }

  // Enable smooth color transitions only after the first paint so initial load never flashes.
  requestAnimationFrame(() => {
    document.documentElement.classList.add("theme-ready");
  });
}
