/**
 * CountryDetails.mjs — Controller for details.html.
 * Loads country profile and exchange rates independently using Promise.allSettled,
 * renders the profile list, wires the save toggle, and mounts CurrencyConverter.
 * Exports: CountryDetails.
 */

import { CONFIG } from "./config.mjs";
import { createIcon } from "./icons.mjs";
import { CurrencyConverter } from "./CurrencyConverter.mjs";
import {
  clearMessages,
  createEmptyState,
  mapApiErrorToMessage,
  setButtonSaved,
  showMessage,
} from "./ui.mjs";
import { formatNumber, getParam, getStorage, isValidCode, qs } from "./utils.mjs";

/**
 * Controls the country details page.
 */
export class CountryDetails {
  /**
   * @param {{ services: object, favorites: object }} deps
   */
  constructor({ services, favorites }) {
    this.services = services;
    this.favorites = favorites;
    this.country = null;
    this.converter = null;
  }

  /**
   * Initializes the page, validates `?code=`, and loads country + rates independently.
   */
  async init() {
    this.#wireBackLink();

    const rawCode = getParam("code");
    const code = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
    const messagesEl = qs("#details-messages");
    const shellEl = qs("#details-shell");

    if (!isValidCode(code)) {
      this.#renderNotFound(shellEl, messagesEl);
      return;
    }

    this.#renderSkeletons();

    const homeCurrency =
      getStorage(CONFIG.storage.homeCurrencyKey, CONFIG.ui.defaultHomeCurrency) ||
      CONFIG.ui.defaultHomeCurrency;

    /**
     * Concept note — Promise.allSettled:
     * Unlike Promise.all (which rejects immediately if any one request fails),
     * Promise.allSettled waits for both requests to finish and reports each outcome
     * independently, so a failure in exchange rates never breaks the country profile.
     */
    const [countryResult, ratesResult] = await Promise.allSettled([
      this.services.getCountryByCode(code),
      this.services.getExchangeRates(homeCurrency),
    ]);

    if (countryResult.status === "rejected") {
      const err = countryResult.reason;
      if (err?.kind === "not-found") {
        this.#renderNotFound(shellEl, messagesEl);
      } else {
        shellEl.hidden = true;
        clearMessages(messagesEl);
        const mapped = mapApiErrorToMessage(err, "details");
        showMessage(messagesEl, {
          variant: "error",
          title: mapped.title,
          text: mapped.text,
          actionLabel: mapped.canRetry ? "Retry" : "",
          onAction: mapped.canRetry ? () => this.init() : null,
          disableActionSeconds: mapped.cooldownSeconds,
        });
      }
      return;
    }

    this.country = countryResult.value.country;
    document.title = `${this.country.name} – Travel Buddy`;
    this.#renderHero();
    this.#renderProfile();

    const converterMessagesEl = qs("#converter-messages");
    const converterContentEl = qs("#converter-content");
    const budgetContentEl = qs("#budget-content");

    if (ratesResult.status === "rejected") {
      this.#renderRatesError(converterMessagesEl, converterContentEl, budgetContentEl, ratesResult.reason, homeCurrency);
      return;
    }

    const rateData = ratesResult.value;
    if (rateData.stale) {
      const updated = new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(rateData.updatedAt));
      showMessage(converterMessagesEl, {
        variant: "warning",
        title: "Using saved exchange rates",
        text: `Using saved rates from ${updated}. They may be out of date.`,
        actionLabel: "Retry",
        onAction: () => this.#reloadRates(homeCurrency),
      });
    }

    this.#mountConverter(rateData);
  }

  #wireBackLink() {
    const backLink = qs("#back-link");
    if (!backLink) return;
    backLink.addEventListener("click", (event) => {
      try {
        if (document.referrer && new URL(document.referrer).origin === window.location.origin) {
          event.preventDefault();
          window.history.back();
        }
      } catch {
        // Default href="index.html" applies
      }
    });
  }

  #renderSkeletons() {
    const profileEl = qs("#profile-content");
    const converterEl = qs("#converter-content");
    if (profileEl) {
      profileEl.textContent = "Loading country profile…";
    }
    if (converterEl) {
      converterEl.textContent = "Loading exchange rates…";
    }
  }

  #renderNotFound(shellEl, messagesEl) {
    if (shellEl) shellEl.hidden = true;
    clearMessages(messagesEl);
    const empty = createEmptyState({
      iconName: "globe",
      text: "We couldn't find that country.",
      actionLabel: "Back to destinations",
      actionHref: "index.html",
    });
    messagesEl.append(empty);
  }

  #renderHero() {
    const hero = qs("#country-hero");
    if (!hero) return;
    hero.replaceChildren();

    const top = document.createElement("div");
    top.className = "country-hero__top";

    if (this.country.flagUrl) {
      const img = document.createElement("img");
      img.className = "country-hero__flag";
      img.src = this.country.flagUrl;
      img.alt = this.country.flagAlt || `Flag of ${this.country.name}`;
      img.width = 160;
      img.height = 107;
      img.setAttribute("fetchpriority", "high");
      top.append(img);
    }

    const titleWrap = document.createElement("div");
    const h1 = document.createElement("h1");
    h1.id = "country-name";
    h1.className = "title-2xl";
    h1.textContent = this.country.name;
    titleWrap.append(h1);

    if (this.country.officialName && this.country.officialName !== this.country.name) {
      const official = document.createElement("p");
      official.className = "country-hero__official";
      official.textContent = this.country.officialName;
      titleWrap.append(official);
    }

    const capital = this.country.capitals?.length ? this.country.capitals[0] : "No capital listed";
    const metaParts = [this.country.region, this.country.subregion, `Capital: ${capital}`].filter(Boolean);
    const meta = document.createElement("p");
    meta.className = "country-hero__meta";
    meta.textContent = metaParts.join(" · ");
    titleWrap.append(meta);

    top.append(titleWrap);

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "button country-hero__save";
    saveBtn.append(createIcon("heart", { size: 18 }));
    const labelSpan = document.createElement("span");
    labelSpan.className = "save-button__label";
    saveBtn.append(labelSpan);

    const syncBtn = () => {
      setButtonSaved(saveBtn, this.favorites.has(this.country.code), this.country.name, {
        visibleLabel: true,
      });
    };
    syncBtn();
    this.favorites.subscribe(syncBtn);

    saveBtn.addEventListener("click", () => {
      if (this.favorites.has(this.country.code)) {
        this.favorites.remove(this.country.code);
      } else {
        const budget = this.converter ? this.converter.getValidBudgetPayload() : null;
        this.favorites.add({
          code: this.country.code,
          name: this.country.name,
          flagUrl: this.country.flagUrl,
          flagAlt: this.country.flagAlt,
          ...(budget ? { budget } : {}),
        });
      }
    });

    hero.append(top, saveBtn);
  }

  #renderProfile() {
    const container = qs("#profile-content");
    if (!container) return;
    container.replaceChildren();

    const dl = document.createElement("dl");
    dl.className = "profile-list";

    const rows = [
      { label: "Capital", value: this.country.capitals?.length ? this.country.capitals.join(", ") : "" },
      { label: "Region", value: this.country.region },
      { label: "Subregion", value: this.country.subregion },
      {
        label: "Population",
        value: Number.isFinite(this.country.population) ? formatNumber(this.country.population) : "",
      },
      { label: "Languages", value: this.country.languages?.length ? this.country.languages.join(", ") : "" },
      {
        label: "Currencies",
        value: this.country.currencies?.length
          ? this.country.currencies.map((c) => `${c.name} (${c.code}${c.symbol ? `, ${c.symbol}` : ""})`).join(", ")
          : "",
      },
    ];

    for (const row of rows) {
      dl.append(this.#createProfileRow(row.label, row.value));
    }

    // Timezones with <details> disclosure when > 3
    const tz = this.country.timezones || [];
    const tzRow = document.createElement("div");
    tzRow.className = "profile-list__row";
    const dt = document.createElement("dt");
    dt.textContent = "Timezones";
    const dd = document.createElement("dd");
    if (tz.length === 0) {
      dd.className = "muted";
      dd.textContent = "Not available";
    } else if (tz.length <= 3) {
      dd.textContent = tz.join(", ");
    } else {
      dd.append(document.createTextNode(`${tz.slice(0, 3).join(", ")} `));
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = `Show all ${tz.length} timezones`;
      const full = document.createElement("p");
      full.textContent = tz.join(", ");
      details.append(summary, full);
      dd.append(details);
    }
    tzRow.append(dt, dd);
    dl.append(tzRow);

    container.append(dl);
  }

  #createProfileRow(label, value) {
    const row = document.createElement("div");
    row.className = "profile-list__row";
    const dt = document.createElement("dt");
    dt.textContent = label;
    const dd = document.createElement("dd");
    if (value) {
      dd.textContent = value;
    } else {
      dd.className = "muted";
      dd.textContent = "Not available";
    }
    row.append(dt, dd);
    return row;
  }

  #mountConverter(rateData) {
    const converterContentEl = qs("#converter-content");
    const budgetContentEl = qs("#budget-content");
    const savedFav = this.favorites.list().find((item) => item.code === this.country.code);

    this.converter = new CurrencyConverter({
      country: this.country,
      rateData,
      converterContainer: converterContentEl,
      budgetContainer: budgetContentEl,
      initialBudget: savedFav?.budget || null,
      onHomeCurrencyChange: (nextBase) => this.#reloadRates(nextBase),
      onBudgetValidChange: (budget) => {
        if (this.favorites.has(this.country.code)) {
          this.favorites.updateBudget(this.country.code, budget);
        }
      },
    });

    this.converter.render();
  }

  async #reloadRates(baseCurrency) {
    const converterMessagesEl = qs("#converter-messages");
    clearMessages(converterMessagesEl);
    try {
      const rateData = await this.services.getExchangeRates(baseCurrency);
      if (rateData.stale) {
        const updated = new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(rateData.updatedAt));
        showMessage(converterMessagesEl, {
          variant: "warning",
          title: "Using saved exchange rates",
          text: `Using saved rates from ${updated}. They may be out of date.`,
          actionLabel: "Retry",
          onAction: () => this.#reloadRates(baseCurrency),
        });
      }
      if (this.converter) {
        this.converter.setRateData(rateData);
      } else {
        this.#mountConverter(rateData);
      }
    } catch (err) {
      const mapped = mapApiErrorToMessage(err, "rates");
      showMessage(converterMessagesEl, {
        variant: "error",
        title: mapped.title,
        text: mapped.text,
        actionLabel: mapped.canRetry ? "Retry" : "",
        onAction: mapped.canRetry ? () => this.#reloadRates(baseCurrency) : null,
        disableActionSeconds: mapped.cooldownSeconds,
      });
    }
  }

  #renderRatesError(messagesEl, converterEl, budgetEl, err, baseCurrency) {
    clearMessages(messagesEl);
    const mapped = mapApiErrorToMessage(err, "rates");
    showMessage(messagesEl, {
      variant: "error",
      title: mapped.title,
      text: mapped.text,
      actionLabel: mapped.canRetry ? "Retry" : "",
      onAction: mapped.canRetry ? () => this.#reloadRates(baseCurrency) : null,
      disableActionSeconds: mapped.cooldownSeconds,
    });
    if (converterEl) converterEl.textContent = "Converter unavailable until rates load.";
    if (budgetEl) budgetEl.textContent = "Trip budget unavailable until rates load.";
  }
}
