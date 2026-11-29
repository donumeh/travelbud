/**
 * ui.mjs — Reusable DOM builders for country cards, favorite rows, skeletons,
 * status/error banners, empty states, and accessible live-region updates.
 * All dynamic text is inserted via `textContent` (never `innerHTML` with API data).
 * Exports: createCountryCard, createFavoriteRow, createSkeletonCards, showMessage,
 * clearMessages, createEmptyState, setStatus, setButtonSaved, mapApiErrorToMessage.
 */

import { createIcon } from "./icons.mjs";
import { formatCompact, formatMoney } from "./utils.mjs";

/**
 * Updates a button's `aria-pressed` state and accessible label for save/remove.
 * @param {HTMLButtonElement} button
 * @param {boolean} isSaved
 * @param {string} countryName
 * @param {{ visibleLabel?: boolean }} [options]
 */
export function setButtonSaved(button, isSaved, countryName, { visibleLabel = false } = {}) {
  button.setAttribute("aria-pressed", String(Boolean(isSaved)));
  if (visibleLabel) {
    const labelSpan = button.querySelector(".save-button__label");
    if (labelSpan) {
      labelSpan.textContent = isSaved ? "Saved" : "Save trip";
    }
    button.classList.toggle("button--accent", !isSaved);
    button.classList.toggle("button--secondary", isSaved);
  } else {
    const sr = button.querySelector(".visually-hidden");
    if (sr) {
      sr.textContent = isSaved
        ? `Remove ${countryName} from favorites`
        : `Save ${countryName} to favorites`;
    }
  }
}

/**
 * Builds a country card `<li>` element for the home grid.
 * @param {object} country - normalized Country object
 * @param {{ index?: number, isSaved?: boolean, animateMode?: "initial"|"more"|"none" }} [options]
 * @returns {HTMLLIElement}
 */
export function createCountryCard(country, { index = 0, isSaved = false, animateMode = "initial" } = {}) {
  const li = document.createElement("li");
  li.className = "country-card";
  if (animateMode === "initial") {
    li.classList.add("country-card--animate");
    li.style.setProperty("--i", String(Math.min(index, 11)));
  } else if (animateMode === "more") {
    li.classList.add("country-card--animate-more");
  }

  const link = document.createElement("a");
  link.className = "country-card__link";
  link.href = `details.html?code=${encodeURIComponent(country.code)}`;

  const flagWrap = document.createElement("div");
  flagWrap.className = "country-card__flag-wrap";
  if (country.flagUrl) {
    const img = document.createElement("img");
    img.className = "country-card__flag";
    img.src = country.flagUrl;
    img.alt = country.flagAlt || `Flag of ${country.name}`;
    img.width = 64;
    img.height = 43;
    img.loading = "lazy";
    img.decoding = "async";
    flagWrap.append(img);
  } else {
    flagWrap.append(createIcon("globe", { size: 22 }));
  }

  const body = document.createElement("div");
  body.className = "country-card__body";

  const title = document.createElement("h3");
  title.className = "country-card__title";
  title.textContent = country.name;

  const capitalText = country.capitals?.length ? country.capitals[0] : "No capital listed";
  const popText = Number.isFinite(country.population)
    ? formatCompact(country.population)
    : "Population unknown";

  const meta = document.createElement("p");
  meta.className = "country-card__meta";
  meta.textContent = `${capitalText} · ${popText}`;

  const region = document.createElement("p");
  region.className = "country-card__region";
  region.textContent = country.region || "Region unknown";

  body.append(title, meta, region);
  link.append(flagWrap, body);

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "save-button";
  saveBtn.dataset.code = country.code;
  saveBtn.append(createIcon("heart", { size: 20 }));

  const sr = document.createElement("span");
  sr.className = "visually-hidden";
  saveBtn.append(sr);
  setButtonSaved(saveBtn, isSaved, country.name);

  li.append(link, saveBtn);
  return li;
}

/**
 * Builds a compact saved-trip row `<li>` for the favorites panel/view.
 * @param {object} favorite
 * @param {(code: string, row: HTMLLIElement) => void} onRemove
 * @returns {HTMLLIElement}
 */
export function createFavoriteRow(favorite, onRemove) {
  const li = document.createElement("li");
  li.className = "favorite-row";
  li.dataset.code = favorite.code;

  const link = document.createElement("a");
  link.className = "favorite-row__link";
  link.href = `details.html?code=${encodeURIComponent(favorite.code)}`;

  if (favorite.flagUrl) {
    const img = document.createElement("img");
    img.className = "favorite-row__flag";
    img.src = favorite.flagUrl;
    img.alt = favorite.flagAlt || `Flag of ${favorite.name}`;
    img.width = 36;
    img.height = 24;
    img.loading = "lazy";
    img.decoding = "async";
    link.append(img);
  }

  const textWrap = document.createElement("div");
  textWrap.className = "favorite-row__text";

  const name = document.createElement("span");
  name.className = "favorite-row__name";
  name.textContent = favorite.name;
  textWrap.append(name);

  if (favorite.budget && Number.isFinite(favorite.budget.dailyBudget) && Number.isFinite(favorite.budget.days)) {
    const total = favorite.budget.dailyBudget * favorite.budget.days;
    const budgetSpan = document.createElement("span");
    budgetSpan.className = "favorite-row__budget";
    budgetSpan.textContent = `${formatMoney(total, favorite.budget.homeCurrency)} · ${favorite.budget.days}d`;
    textWrap.append(budgetSpan);
  }

  link.append(textWrap);

  const removeBtn = document.createElement("button");
  removeBtn.type = "button";
  removeBtn.className = "icon-button";
  removeBtn.setAttribute("aria-label", `Remove ${favorite.name} from saved trips`);
  removeBtn.append(createIcon("trash", { size: 18 }));
  removeBtn.addEventListener("click", () => onRemove(favorite.code, li));

  li.append(link, removeBtn);
  return li;
}

/**
 * Generates `count` skeleton placeholder cards for loading states.
 * @param {number} [count=12]
 * @returns {DocumentFragment}
 */
export function createSkeletonCards(count = 12) {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i += 1) {
    const li = document.createElement("li");
    li.className = "skeleton-card";
    li.setAttribute("aria-hidden", "true");

    const flag = document.createElement("div");
    flag.className = "skeleton-block skeleton-flag";

    const line1 = document.createElement("div");
    line1.className = "skeleton-block skeleton-line";

    const line2 = document.createElement("div");
    line2.className = "skeleton-block skeleton-line skeleton-line--short";

    li.append(flag, line1, line2);
    frag.append(li);
  }
  return frag;
}

/**
 * Renders a reusable status/error/warning/success banner inside `container`.
 * @param {HTMLElement} container
 * @param {{ variant?: "info"|"warning"|"error"|"success", title: string, text?: string, actionLabel?: string, onAction?: Function, disableActionSeconds?: number }} options
 * @returns {HTMLDivElement}
 */
export function showMessage(
  container,
  { variant = "info", title, text = "", actionLabel = "", onAction = null, disableActionSeconds = 0 },
) {
  const box = document.createElement("div");
  box.className = `message message--${variant}`;
  box.setAttribute("role", variant === "error" ? "alert" : "status");

  const iconWrap = document.createElement("span");
  iconWrap.className = "message__icon";
  iconWrap.setAttribute("aria-hidden", "true");
  iconWrap.append(createIcon(variant === "error" || variant === "warning" ? "alert-triangle" : "globe", { size: 20 }));

  const body = document.createElement("div");
  body.className = "message__body";

  const titleEl = document.createElement("p");
  titleEl.className = "message__title";
  titleEl.textContent = title;
  body.append(titleEl);

  if (text) {
    const textEl = document.createElement("p");
    textEl.className = "message__text";
    textEl.textContent = text;
    body.append(textEl);
  }

  box.append(iconWrap, body);

  if (actionLabel && typeof onAction === "function") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "button button--secondary message__action";
    btn.textContent = actionLabel;
    btn.addEventListener("click", onAction);

    if (disableActionSeconds > 0) {
      btn.disabled = true;
      let remaining = disableActionSeconds;
      btn.textContent = `${actionLabel} (${remaining}s)`;
      const timer = setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          clearInterval(timer);
          btn.disabled = false;
          btn.textContent = actionLabel;
        } else {
          btn.textContent = `${actionLabel} (${remaining}s)`;
        }
      }, 1000);
    }

    box.append(btn);
  }

  container.append(box);
  return box;
}

/**
 * Clears all messages from a container.
 * @param {HTMLElement} container
 */
export function clearMessages(container) {
  if (container) container.replaceChildren();
}

/**
 * Creates a reusable empty-state card with an optional action button or link.
 * @param {{ iconName?: string, text: string, actionLabel?: string, onAction?: Function, actionHref?: string }} options
 * @returns {HTMLDivElement}
 */
export function createEmptyState({ iconName = "globe", text, actionLabel = "", onAction = null, actionHref = "" }) {
  const wrap = document.createElement("div");
  wrap.className = "empty-state";

  const iconWrap = document.createElement("span");
  iconWrap.className = "empty-state__icon";
  iconWrap.setAttribute("aria-hidden", "true");
  iconWrap.append(createIcon(iconName, { size: 32 }));

  const p = document.createElement("p");
  p.textContent = text;
  wrap.append(iconWrap, p);

  if (actionLabel && actionHref) {
    const a = document.createElement("a");
    a.className = "button button--secondary";
    a.href = actionHref;
    a.textContent = actionLabel;
    wrap.append(a);
  } else if (actionLabel && typeof onAction === "function") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "button button--secondary";
    btn.textContent = actionLabel;
    btn.addEventListener("click", onAction);
    wrap.append(btn);
  }

  return wrap;
}

/**
 * Updates a live-region element's text cleanly.
 * @param {HTMLElement|null} element
 * @param {string} text
 */
export function setStatus(element, text) {
  if (element) {
    element.textContent = text;
  }
}

/**
 * Maps an ApiError `kind` to a traveler-friendly message from Section 3.8's error matrix.
 * @param {Error} err
 * @param {"countries"|"rates"|"details"} [context="countries"]
 * @returns {{ title: string, text: string, canRetry: boolean, cooldownSeconds: number }}
 */
export function mapApiErrorToMessage(err, context = "countries") {
  const kind = err?.kind || "unknown";
  if (kind === "offline") {
    return {
      title: "Connection unavailable",
      text: "You seem to be offline. Check your connection and try again.",
      canRetry: true,
      cooldownSeconds: 0,
    };
  }
  if (kind === "timeout") {
    return {
      title: "Request timed out",
      text: "The request took too long. Please try again.",
      canRetry: true,
      cooldownSeconds: 0,
    };
  }
  if (kind === "unauthorized") {
    return {
      title: "Access could not be verified",
      text: "We couldn't verify the app's access to country data.",
      canRetry: false,
      cooldownSeconds: 0,
    };
  }
  if (kind === "forbidden") {
    return {
      title: "Country data unavailable",
      text: "Country data is unavailable right now. Please try again later.",
      canRetry: false,
      cooldownSeconds: 0,
    };
  }
  if (kind === "rate-limited") {
    return {
      title: "Too many requests",
      text:
        context === "rates"
          ? "Exchange rates are temporarily unavailable. Try again in a few minutes."
          : "Too many requests. Please wait a few seconds and try again.",
      canRetry: true,
      cooldownSeconds: 10,
    };
  }
  if (kind === "not-found") {
    return {
      title: "Country not found",
      text: "We couldn't find that country.",
      canRetry: false,
      cooldownSeconds: 0,
    };
  }
  if (kind === "bad-data") {
    return {
      title: "Data could not be read",
      text:
        context === "rates"
          ? "We couldn't load exchange rates."
          : "We received data we couldn't read.",
      canRetry: true,
      cooldownSeconds: 0,
    };
  }
  return {
    title: context === "rates" ? "Exchange rates unavailable" : "Country service trouble",
    text:
      context === "rates"
        ? "We couldn't load exchange rates."
        : "The country service is having trouble. Please try again.",
    canRetry: true,
    cooldownSeconds: 0,
  };
}
