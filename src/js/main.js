/**
 * main.js — Application entry point for Travel Buddy.
 * Initializes shared theme, services, and favorites, then starts either
 * the home controller or CountryDetails based on `body[data-page]`.
 */

import { CONFIG } from "./config.mjs";
import { CountryDetails } from "./CountryDetails.mjs";
import { ExternalServices } from "./ExternalServices.mjs";
import { Favorites } from "./favorites.mjs";
import { initTheme } from "./theme.mjs";
import {
  clearMessages,
  createCountryCard,
  createEmptyState,
  createFavoriteRow,
  createSkeletonCards,
  mapApiErrorToMessage,
  setButtonSaved,
  setStatus,
  showMessage,
} from "./ui.mjs";
import { debounce, filterCountries, qs, qsa, setStorage, sortCountries } from "./utils.mjs";

function syncFavoritesCounts(favorites) {
  const count = favorites.count;
  const headerBadge = qs("#favorites-count");
  const navBadge = qs("#nav-favorites-count");
  const live = qs("#favorites-count-live");
  if (headerBadge) headerBadge.textContent = String(count);
  if (navBadge) navBadge.textContent = String(count);
  setStatus(live, `${count} saved ${count === 1 ? "destination" : "destinations"}`);
}

function initHome({ services, favorites }) {
  const mainEl = qs("main.home");
  const searchForm = qs("#search-form");
  const searchInput = qs("#search-input");
  const searchClear = qs("#search-clear");
  const regionSelect = qs("#region-filter");
  const sortSelect = qs("#sort-select");
  const gridEl = qs("#country-grid");
  const summaryEl = qs("#results-summary");
  const messagesEl = qs("#home-messages");
  const loadMoreWrap = qs("#load-more-wrap");
  const loadMoreBtn = qs("#load-more-btn");
  const favoritesListEl = qs("#favorites-list");
  const favoritesStatusEl = qs("#favorites-status");
  const navHome = qs("#nav-home");
  const navFavorites = qs("#nav-favorites");

  const state = {
    countries: [],
    filtered: [],
    query: "",
    region: "all",
    sort: "name-asc",
    visibleCount: CONFIG.ui.pageSize,
    storageWarned: false,
    loadFailedOrStale: false,
  };

  function warnIfStorageBlocked() {
    if (favorites.storageFailed && !state.storageWarned) {
      state.storageWarned = true;
      showMessage(messagesEl, {
        variant: "warning",
        title: "Saving blocked",
        text: "Your browser blocked saving. Favorites won't be remembered after you close this page.",
      });
    }
  }

  function populateRegions(countries) {
    const regions = Array.from(
      new Set(countries.map((c) => c.region).filter((r) => typeof r === "string" && r.length > 0)),
    ).sort((a, b) => a.localeCompare(b));

    regionSelect.replaceChildren();
    const allOpt = document.createElement("option");
    allOpt.value = "all";
    allOpt.textContent = "All regions";
    regionSelect.append(allOpt);

    for (const r of regions) {
      const opt = document.createElement("option");
      opt.value = r;
      opt.textContent = r;
      regionSelect.append(opt);
    }
  }

  function applyFiltersAndRender({ animateMode = "initial" } = {}) {
    const filtered = filterCountries(state.countries, {
      query: state.query,
      region: state.region,
    });
    state.filtered = sortCountries(filtered, state.sort, state.query);

    const total = state.filtered.length;
    const slice = state.filtered.slice(0, state.visibleCount);

    gridEl.replaceChildren();
    if (total === 0) {
      loadMoreWrap.hidden = true;
      const msg = state.query
        ? `No countries match "${state.query}".`
        : "No countries match your search.";
      setStatus(summaryEl, msg);
      gridEl.append(
        createEmptyState({
          iconName: "search",
          text: msg,
          actionLabel: "Clear filters",
          onAction: () => {
            state.query = "";
            state.region = "all";
            state.visibleCount = CONFIG.ui.pageSize;
            searchInput.value = "";
            searchClear.hidden = true;
            regionSelect.value = "all";
            applyFiltersAndRender();
            searchInput.focus();
          },
        }),
      );
      return;
    }

    const frag = document.createDocumentFragment();
    slice.forEach((country, idx) => {
      frag.append(
        createCountryCard(country, {
          index: idx,
          isSaved: favorites.has(country.code),
          animateMode,
        }),
      );
    });
    gridEl.append(frag);

    setStatus(summaryEl, `Showing ${slice.length} of ${total} ${total === 1 ? "country" : "countries"}`);
    loadMoreWrap.hidden = slice.length >= total;
  }

  function renderFavorites() {
    const items = favorites.list();
    favoritesListEl.replaceChildren();

    if (items.length === 0) {
      favoritesListEl.append(
        createEmptyState({
          iconName: "heart",
          text: "Save a destination to see it here.",
          actionLabel: "Browse destinations",
          actionHref: "index.html",
        }),
      );
      return;
    }

    const ul = document.createElement("ul");
    ul.className = "favorites-list";
    for (const item of items) {
      const row = createFavoriteRow(item, (code, rowEl) => {
        const allRows = qsa(".favorite-row", ul);
        const idx = allRows.indexOf(rowEl);
        favorites.remove(code);
        setStatus(favoritesStatusEl, `Removed ${item.name} from saved trips`);

        rowEl.classList.add("favorite-row--removing");
        setTimeout(() => {
          renderFavorites();
          const remaining = qsa(".favorite-row .icon-button", favoritesListEl);
          if (remaining.length > 0) {
            const nextBtn = remaining[Math.min(idx, remaining.length - 1)];
            nextBtn.focus();
          } else {
            qs("#favorites-heading")?.focus();
          }
        }, 160);
      });
      ul.append(row);
    }
    favoritesListEl.append(ul);
  }

  function syncGridHearts() {
    for (const btn of qsa(".save-button", gridEl)) {
      const code = btn.dataset.code;
      const country = state.countries.find((c) => c.code === code);
      if (country) {
        setButtonSaved(btn, favorites.has(code), country.name);
      }
    }
  }

  async function loadCountries({ forceRefresh = false } = {}) {
    clearMessages(messagesEl);
    searchInput.disabled = true;
    searchInput.setAttribute("aria-busy", "true");
    setStatus(summaryEl, "Loading countries…");
    gridEl.replaceChildren(createSkeletonCards(12));
    loadMoreWrap.hidden = true;

    try {
      const res = await services.getAllCountries({ forceRefresh });
      state.countries = res.countries;
      state.loadFailedOrStale = Boolean(res.stale);
      populateRegions(state.countries);

      if (res.stale) {
        showMessage(messagesEl, {
          variant: "warning",
          title: "Showing saved country data",
          text: "Showing saved country data. It may be out of date.",
          actionLabel: "Retry",
          onAction: () => loadCountries({ forceRefresh: true }),
        });
      }

      searchInput.disabled = false;
      searchInput.removeAttribute("aria-busy");
      applyFiltersAndRender();
    } catch (err) {
      state.loadFailedOrStale = true;
      gridEl.replaceChildren();
      setStatus(summaryEl, "");
      const mapped = mapApiErrorToMessage(err, "countries");
      showMessage(messagesEl, {
        variant: "error",
        title: mapped.title,
        text: mapped.text,
        actionLabel: mapped.canRetry ? "Retry" : "",
        onAction: mapped.canRetry ? () => loadCountries({ forceRefresh: true }) : null,
        disableActionSeconds: mapped.cooldownSeconds,
      });
    }
  }

  // Search & filter listeners
  searchForm.addEventListener("submit", (e) => e.preventDefault());

  const runSearch = debounce(() => {
    state.query = searchInput.value;
    state.visibleCount = CONFIG.ui.pageSize;
    applyFiltersAndRender();
  }, CONFIG.ui.searchDebounceMs);

  searchInput.addEventListener("input", () => {
    searchClear.hidden = searchInput.value.length === 0;
    runSearch();
  });

  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && searchInput.value) {
      e.preventDefault();
      runSearch.cancel();
      searchInput.value = "";
      searchClear.hidden = true;
      state.query = "";
      state.visibleCount = CONFIG.ui.pageSize;
      applyFiltersAndRender();
    }
  });

  searchClear.addEventListener("click", () => {
    runSearch.cancel();
    searchInput.value = "";
    searchClear.hidden = true;
    state.query = "";
    state.visibleCount = CONFIG.ui.pageSize;
    applyFiltersAndRender();
    searchInput.focus();
  });

  regionSelect.addEventListener("change", () => {
    state.region = regionSelect.value;
    state.visibleCount = CONFIG.ui.pageSize;
    applyFiltersAndRender();
  });

  sortSelect.addEventListener("change", () => {
    state.sort = sortSelect.value;
    state.visibleCount = CONFIG.ui.pageSize;
    applyFiltersAndRender();
  });

  loadMoreBtn.addEventListener("click", () => {
    const prevCount = state.visibleCount;
    state.visibleCount += CONFIG.ui.pageSize;
    const slice = state.filtered.slice(prevCount, state.visibleCount);
    const total = state.filtered.length;

    const frag = document.createDocumentFragment();
    slice.forEach((country, idx) => {
      frag.append(
        createCountryCard(country, {
          index: idx,
          isSaved: favorites.has(country.code),
          animateMode: "more",
        }),
      );
    });
    gridEl.append(frag);

    const renderedTotal = Math.min(state.visibleCount, total);
    setStatus(summaryEl, `Showing ${renderedTotal} of ${total} ${total === 1 ? "country" : "countries"}`);
    loadMoreWrap.hidden = renderedTotal >= total;

    const newCards = qsa(".country-card .country-card__link", gridEl);
    if (newCards[prevCount]) {
      newCards[prevCount].focus();
    }
  });

  // Event delegation for heart buttons on cards
  gridEl.addEventListener("click", (e) => {
    const btn = e.target.closest(".save-button");
    if (!btn) return;
    const code = btn.dataset.code;
    const country = state.countries.find((c) => c.code === code);
    if (!country) return;

    if (favorites.has(code)) {
      favorites.remove(code);
      setStatus(favoritesStatusEl, `Removed ${country.name} from saved trips`);
    } else {
      if (favorites.count >= CONFIG.ui.maxFavorites) {
        clearMessages(messagesEl);
        showMessage(messagesEl, {
          variant: "warning",
          title: "Saved trips list is full",
          text: "Your saved trips list is full. Remove one to add another.",
        });
        return;
      }
      favorites.add({
        code: country.code,
        name: country.name,
        flagUrl: country.flagUrl,
        flagAlt: country.flagAlt,
      });
      warnIfStorageBlocked();
      btn.classList.remove("save-button--pop");
      void btn.offsetWidth;
      btn.classList.add("save-button--pop");
      setStatus(favoritesStatusEl, `${country.name} saved`);
    }
  });

  favorites.subscribe(() => {
    syncFavoritesCounts(favorites);
    syncGridHearts();
    renderFavorites();
  });

  // Mobile #favorites view switching
  function syncViewFromHash({ moveFocus = false } = {}) {
    const isFav = window.location.hash === "#favorites";
    mainEl.dataset.view = isFav ? "favorites" : "home";
    if (navHome && navFavorites) {
      if (isFav) {
        navHome.removeAttribute("aria-current");
        navFavorites.setAttribute("aria-current", "page");
      } else {
        navFavorites.removeAttribute("aria-current");
        navHome.setAttribute("aria-current", "page");
      }
    }
    if (moveFocus) {
      const heading = isFav ? qs("#favorites-heading") : qs("#destinations-heading");
      heading?.focus();
    }
  }

  window.addEventListener("hashchange", () => syncViewFromHash({ moveFocus: true }));

  window.addEventListener("online", () => {
    if (state.loadFailedOrStale) {
      clearMessages(messagesEl);
      showMessage(messagesEl, {
        variant: "info",
        title: "You're back online",
        text: "You're back online. Reload country data?",
        actionLabel: "Reload data",
        onAction: () => loadCountries({ forceRefresh: true }),
      });
    }
  });

  syncViewFromHash({ moveFocus: false });
  renderFavorites();
  loadCountries();
}

function initApp() {
  initTheme(qs("#theme-toggle"));

  const services = new ExternalServices();
  const favorites = new Favorites();
  syncFavoritesCounts(favorites);
  favorites.subscribe(() => syncFavoritesCounts(favorites));

  // Ensure a default home currency key exists or stays clean
  if (typeof window !== "undefined") {
    window.addEventListener("unhandledrejection", (event) => {
      event.preventDefault();
      const slot = qs("#home-messages") || qs("#details-messages");
      if (slot) {
        showMessage(slot, {
          variant: "error",
          title: "Something went wrong",
          text: "An unexpected error occurred. Please try again.",
        });
      }
    });
  }

  const page = document.body?.dataset?.page;
  if (page === "details") {
    const details = new CountryDetails({ services, favorites });
    details.init();
  } else {
    initHome({ services, favorites });
  }
}

// Keep reference to setStorage imported for potential future state hooks cleanly
void setStorage;
initApp();
