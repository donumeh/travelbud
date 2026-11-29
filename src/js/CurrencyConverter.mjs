/**
 * CurrencyConverter.mjs — Pure conversion and budget math plus the interactive
 * converter, trip budget calculator, and export UI on details.html.
 * Exports: convert, calculateBudget, validateAmountInput, validateBudgetInputs, CurrencyConverter.
 */

import { CONFIG } from "./config.mjs";
import { createIcon } from "./icons.mjs";
import { setStatus } from "./ui.mjs";
import {
  debounce,
  formatMoney,
  getStorage,
  parseAmount,
  setStorage,
} from "./utils.mjs";
import { buildSummaryCsv, buildSummaryText, downloadFile, formatLocalDate } from "./export.mjs";

const MAX_DAILY_BUDGET = 100_000_000;
const MAX_DAYS = 365;

/**
 * Converts `amount` using `rate` (destination units per 1 home unit).
 * @param {number} amount
 * @param {number} rate
 * @param {"toDestination"|"toHome"} [direction="toDestination"]
 * @returns {number|null}
 */
export function convert(amount, rate, direction = "toDestination") {
  if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(rate) || rate <= 0) {
    return null;
  }
  return direction === "toDestination" ? amount * rate : amount / rate;
}

/**
 * Calculates trip budget totals in home and destination currencies.
 * @param {{ dailyBudget: number, days: number, rate?: number|null }} params
 * @returns {{ totalHome: number, dailyDestination: number|null, totalDestination: number|null }|null}
 */
export function calculateBudget({ dailyBudget, days, rate = null }) {
  if (
    !Number.isFinite(dailyBudget) ||
    dailyBudget <= 0 ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > MAX_DAYS
  ) {
    return null;
  }
  const totalHome = dailyBudget * days;
  const hasRate = Number.isFinite(rate) && rate > 0;
  return {
    totalHome,
    dailyDestination: hasRate ? dailyBudget * rate : null,
    totalDestination: hasRate ? totalHome * rate : null,
  };
}

/**
 * Validates the currency converter amount text and returns specific traveler-facing errors.
 * @param {string} rawText
 * @returns {{ valid: boolean, value: number|null, error: string }}
 */
export function validateAmountInput(rawText) {
  const trimmed = String(rawText ?? "").trim();
  if (!trimmed) {
    return { valid: false, value: null, error: "Enter an amount." };
  }
  const cleaned = trimmed.replaceAll(",", "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { valid: false, value: null, error: "Enter a number, like 100 or 49.99." };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    return { valid: false, value: null, error: "Enter a number, like 100 or 49.99." };
  }
  if (num < 0) {
    return { valid: false, value: null, error: "The amount can't be negative." };
  }
  const parsed = parseAmount(trimmed);
  if (parsed === null) {
    return { valid: false, value: null, error: "That amount is too large." };
  }
  return { valid: true, value: parsed, error: "" };
}

/**
 * Validates daily budget and days inputs.
 * @param {{ dailyBudget: string, days: string }} inputs
 * @returns {{ valid: boolean, dailyBudget: number|null, days: number|null, errors: { dailyBudget: string, days: string } }}
 */
export function validateBudgetInputs({ dailyBudget: rawDaily, days: rawDays }) {
  const errors = { dailyBudget: "", days: "" };
  let dailyVal = null;
  let daysVal = null;

  const dailyStr = String(rawDaily ?? "").trim();
  if (!dailyStr) {
    errors.dailyBudget = "Enter a daily budget.";
  } else {
    const cleaned = dailyStr.replaceAll(",", "");
    if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
      errors.dailyBudget = "Enter a number, like 80.";
    } else {
      const n = Number(cleaned);
      if (!Number.isFinite(n) || n <= 0) {
        errors.dailyBudget = "The daily budget must be more than 0.";
      } else if (n > MAX_DAILY_BUDGET) {
        errors.dailyBudget = "That daily budget is too large.";
      } else {
        dailyVal = n;
      }
    }
  }

  const daysStr = String(rawDays ?? "").trim();
  if (!daysStr) {
    errors.days = "Enter the number of days.";
  } else if (!/^\d+(\.0+)?$/.test(daysStr)) {
    errors.days = "Use a whole number of days, like 7.";
  } else {
    const d = Number(daysStr);
    if (!Number.isInteger(d) || d < 1 || d > MAX_DAYS) {
      errors.days = "Choose between 1 and 365 days.";
    } else {
      daysVal = d;
    }
  }

  return {
    valid: !errors.dailyBudget && !errors.days,
    dailyBudget: dailyVal,
    days: daysVal,
    errors,
  };
}

function getCurrencyDisplayName(code) {
  try {
    if (typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function") {
      const dn = new Intl.DisplayNames(["en"], { type: "currency" });
      const label = dn.of(code);
      if (label && label !== code) return `${code} – ${label}`;
    }
  } catch {
    // Fallback to code only
  }
  return code;
}

/**
 * Interactive controller for the currency converter, trip budget calculator, and export controls.
 */
export class CurrencyConverter {
  /**
   * @param {object} options
   */
  constructor({
    country,
    rateData,
    converterContainer,
    budgetContainer,
    onHomeCurrencyChange,
    onBudgetValidChange,
    initialBudget = null,
  }) {
    this.country = country;
    this.rateData = rateData;
    this.converterContainer = converterContainer;
    this.budgetContainer = budgetContainer;
    this.onHomeCurrencyChange = onHomeCurrencyChange;
    this.onBudgetValidChange = onBudgetValidChange;
    this.initialBudget = initialBudget;

    this.homeCurrency =
      getStorage(CONFIG.storage.homeCurrencyKey, CONFIG.ui.defaultHomeCurrency) ||
      CONFIG.ui.defaultHomeCurrency;
    this.direction = "toDestination";
    this.destinationCurrency = country.currencies?.[0]?.code || "";

    this.announceConverter = debounce((text) => setStatus(this.converterLiveEl, text), CONFIG.ui.liveAnnounceDebounceMs);
    this.announceBudget = debounce((text) => setStatus(this.budgetLiveEl, text), CONFIG.ui.liveAnnounceDebounceMs);
    this.saveBudgetDebounced = debounce((budget) => {
      if (typeof this.onBudgetValidChange === "function") {
        this.onBudgetValidChange(budget);
      }
    }, CONFIG.ui.budgetSaveDebounceMs);
  }

  get currentRate() {
    if (!this.destinationCurrency) return null;
    if (this.homeCurrency === this.destinationCurrency) return 1;
    const rate = this.rateData?.rates?.[this.destinationCurrency];
    return Number.isFinite(rate) && rate > 0 ? rate : null;
  }

  setRateData(rateData) {
    this.rateData = rateData;
    if (rateData?.base) {
      this.homeCurrency = rateData.base;
    }
    this.#updateConverterOutput();
    this.#updateBudgetOutput();
  }

  render() {
    this.#renderConverter();
    this.#renderBudget();
    this.#updateConverterOutput();
    this.#updateBudgetOutput();
  }

  #renderConverter() {
    this.converterContainer.replaceChildren();
    if (!this.country.currencies?.length) {
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = "This destination has no listed currency.";
      this.converterContainer.append(p);
      return;
    }

    const rateKeys = this.rateData?.rates ? Object.keys(this.rateData.rates).sort() : [this.homeCurrency];
    if (!rateKeys.includes(this.homeCurrency)) rateKeys.unshift(this.homeCurrency);

    const grid = document.createElement("div");
    grid.className = "converter-grid";

    // Home currency select
    const homeField = document.createElement("div");
    homeField.className = "field";
    const homeLabel = document.createElement("label");
    homeLabel.className = "field__label";
    homeLabel.setAttribute("for", "home-currency");
    homeLabel.textContent = "Home currency";
    const homeSelect = document.createElement("select");
    homeSelect.id = "home-currency";
    homeSelect.className = "select";
    for (const code of rateKeys) {
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = getCurrencyDisplayName(code);
      if (code === this.homeCurrency) opt.selected = true;
      homeSelect.append(opt);
    }
    homeField.append(homeLabel, homeSelect);

    // Swap button
    const swapBtn = document.createElement("button");
    swapBtn.type = "button";
    swapBtn.className = "icon-button converter-swap";
    swapBtn.setAttribute("aria-label", "Swap currencies");
    swapBtn.append(createIcon("swap", { size: 20 }));

    // Amount input
    const amountField = document.createElement("div");
    amountField.className = "field";
    const amountLabel = document.createElement("label");
    amountLabel.className = "field__label";
    amountLabel.setAttribute("for", "converter-amount");
    amountLabel.textContent = `Amount in ${this.homeCurrency}`;
    const amountInput = document.createElement("input");
    amountInput.id = "converter-amount";
    amountInput.className = "input tabular-nums";
    amountInput.type = "number";
    amountInput.inputMode = "decimal";
    amountInput.min = "0";
    amountInput.step = "any";
    amountInput.value = "100";
    const amountError = document.createElement("p");
    amountError.id = "amount-error";
    amountError.className = "field-error";
    amountError.hidden = true;
    amountField.append(amountLabel, amountInput, amountError);

    grid.append(homeField, swapBtn, amountField);
    this.converterContainer.append(grid);

    // Multiple destination currencies select if applicable
    if (this.country.currencies.length > 1) {
      const destField = document.createElement("div");
      destField.className = "field";
      const destLabel = document.createElement("label");
      destLabel.className = "field__label";
      destLabel.setAttribute("for", "dest-currency");
      destLabel.textContent = "Destination currency";
      const destSelect = document.createElement("select");
      destSelect.id = "dest-currency";
      destSelect.className = "select";
      for (const cur of this.country.currencies) {
        const opt = document.createElement("option");
        opt.value = cur.code;
        opt.textContent = `${cur.code} – ${cur.name}`;
        if (cur.code === this.destinationCurrency) opt.selected = true;
        destSelect.append(opt);
      }
      destSelect.addEventListener("change", () => {
        this.destinationCurrency = destSelect.value;
        this.#updateDirectionLabels();
        this.#updateConverterOutput();
        this.#updateBudgetOutput();
      });
      destField.append(destLabel, destSelect);
      this.converterContainer.append(destField);
    }

    const resultBox = document.createElement("div");
    resultBox.className = "converter-result";
    const resultValue = document.createElement("p");
    resultValue.className = "converter-result__value";
    const rateLine = document.createElement("p");
    rateLine.className = "converter-result__rate";
    const noteLine = document.createElement("p");
    noteLine.className = "field__hint";
    noteLine.hidden = true;

    const liveEl = document.createElement("p");
    liveEl.className = "visually-hidden";
    liveEl.setAttribute("role", "status");
    liveEl.setAttribute("aria-live", "polite");
    liveEl.setAttribute("aria-atomic", "true");

    resultBox.append(resultValue, rateLine, noteLine, liveEl);
    this.converterContainer.append(resultBox);

    this.homeSelect = homeSelect;
    this.swapBtn = swapBtn;
    this.amountInput = amountInput;
    this.amountLabel = amountLabel;
    this.amountError = amountError;
    this.resultValue = resultValue;
    this.rateLine = rateLine;
    this.noteLine = noteLine;
    this.converterLiveEl = liveEl;

    homeSelect.addEventListener("change", async () => {
      const nextBase = homeSelect.value;
      this.homeCurrency = nextBase;
      setStorage(CONFIG.storage.homeCurrencyKey, nextBase);
      this.#updateDirectionLabels();
      if (typeof this.onHomeCurrencyChange === "function") {
        homeSelect.disabled = true;
        swapBtn.disabled = true;
        this.converterContainer.setAttribute("aria-busy", "true");
        this.resultValue.textContent = "Updating rates…";
        try {
          await this.onHomeCurrencyChange(nextBase);
        } finally {
          homeSelect.disabled = false;
          swapBtn.disabled = false;
          this.converterContainer.removeAttribute("aria-busy");
        }
      }
    });

    swapBtn.addEventListener("click", () => {
      this.direction = this.direction === "toDestination" ? "toHome" : "toDestination";
      this.#updateDirectionLabels();
      this.#updateConverterOutput(true);
    });

    amountInput.addEventListener("input", () => {
      const check = validateAmountInput(amountInput.value);
      if (check.valid) {
        amountInput.removeAttribute("aria-invalid");
        amountInput.removeAttribute("aria-describedby");
        amountError.hidden = true;
        amountError.textContent = "";
      }
      this.#updateConverterOutput(true);
    });

    amountInput.addEventListener("blur", () => {
      const check = validateAmountInput(amountInput.value);
      if (!check.valid) {
        amountInput.setAttribute("aria-invalid", "true");
        amountInput.setAttribute("aria-describedby", "amount-error");
        amountError.textContent = check.error;
        amountError.hidden = false;
      }
    });
  }

  #updateDirectionLabels() {
    if (!this.amountLabel) return;
    const inputCurrency = this.direction === "toDestination" ? this.homeCurrency : this.destinationCurrency;
    this.amountLabel.textContent = `Amount in ${inputCurrency}`;
  }

  #updateConverterOutput(announce = false) {
    if (!this.resultValue) return;
    const rate = this.currentRate;
    if (!this.destinationCurrency) return;

    if (this.homeCurrency === this.destinationCurrency) {
      this.noteLine.textContent = "Your home currency is the same as the destination currency.";
      this.noteLine.hidden = false;
    } else {
      this.noteLine.hidden = true;
    }

    if (rate === null) {
      this.resultValue.textContent = `No exchange rate is available for ${this.destinationCurrency}.`;
      this.rateLine.textContent = "";
      return;
    }

    const check = validateAmountInput(this.amountInput.value);
    if (!check.valid) {
      this.resultValue.textContent = "—";
    } else {
      const converted = convert(check.value, rate, this.direction);
      const outCode = this.direction === "toDestination" ? this.destinationCurrency : this.homeCurrency;
      const formatted = formatMoney(converted, outCode);
      this.resultValue.textContent = formatted;
      this.resultValue.classList.remove("is-updating");
      void this.resultValue.offsetWidth;
      this.resultValue.classList.add("is-updating");

      if (announce) {
        this.announceConverter(`Result: ${formatted}`);
      }
    }

    const updatedText = this.rateData?.updatedAt
      ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(this.rateData.updatedAt))
      : formatLocalDate();

    if (this.direction === "toDestination") {
      this.rateLine.textContent = `1 ${this.homeCurrency} = ${rate.toFixed(4)} ${this.destinationCurrency} · Rates updated ${updatedText}`;
    } else {
      const inv = 1 / rate;
      this.rateLine.textContent = `1 ${this.destinationCurrency} = ${inv.toFixed(4)} ${this.homeCurrency} · Rates updated ${updatedText}`;
    }
  }

  #renderBudget() {
    this.budgetContainer.replaceChildren();

    const grid = document.createElement("div");
    grid.className = "budget-grid";

    // Daily budget
    const dailyField = document.createElement("div");
    dailyField.className = "field";
    const dailyLabel = document.createElement("label");
    dailyLabel.className = "field__label";
    dailyLabel.setAttribute("for", "daily-budget");
    dailyLabel.textContent = `Daily budget (${this.homeCurrency})`;
    const dailyInput = document.createElement("input");
    dailyInput.id = "daily-budget";
    dailyInput.className = "input tabular-nums";
    dailyInput.type = "number";
    dailyInput.inputMode = "decimal";
    dailyInput.min = "0";
    dailyInput.step = "any";
    dailyInput.placeholder = "e.g. 80";
    if (this.initialBudget && Number.isFinite(this.initialBudget.dailyBudget)) {
      dailyInput.value = String(this.initialBudget.dailyBudget);
    }
    const dailyError = document.createElement("p");
    dailyError.id = "daily-budget-error";
    dailyError.className = "field-error";
    dailyError.hidden = true;
    dailyField.append(dailyLabel, dailyInput, dailyError);

    // Days
    const daysField = document.createElement("div");
    daysField.className = "field";
    const daysLabel = document.createElement("label");
    daysLabel.className = "field__label";
    daysLabel.setAttribute("for", "trip-days");
    daysLabel.textContent = "Number of days";
    const daysInput = document.createElement("input");
    daysInput.id = "trip-days";
    daysInput.className = "input tabular-nums";
    daysInput.type = "number";
    daysInput.inputMode = "numeric";
    daysInput.min = "1";
    daysInput.max = String(MAX_DAYS);
    daysInput.step = "1";
    daysInput.placeholder = "e.g. 7";
    if (this.initialBudget && Number.isFinite(this.initialBudget.days)) {
      daysInput.value = String(this.initialBudget.days);
    }
    const daysError = document.createElement("p");
    daysError.id = "trip-days-error";
    daysError.className = "field-error";
    daysError.hidden = true;
    daysField.append(daysLabel, daysInput, daysError);

    grid.append(dailyField, daysField);

    const totalsBox = document.createElement("div");
    totalsBox.className = "budget-totals";
    const homeRow = document.createElement("div");
    homeRow.className = "budget-totals__row";
    const homeRowLabel = document.createElement("span");
    homeRowLabel.textContent = `Total (${this.homeCurrency})`;
    const homeRowVal = document.createElement("strong");
    homeRowVal.textContent = "—";
    homeRow.append(homeRowLabel, homeRowVal);

    const destRow = document.createElement("div");
    destRow.className = "budget-totals__row";
    const destRowLabel = document.createElement("span");
    destRowLabel.textContent = this.destinationCurrency ? `Total (${this.destinationCurrency})` : "Local total";
    const destRowVal = document.createElement("strong");
    destRowVal.textContent = "—";
    destRow.append(destRowLabel, destRowVal);

    const budgetNote = document.createElement("p");
    budgetNote.className = "field__hint";
    budgetNote.hidden = true;

    const budgetLive = document.createElement("p");
    budgetLive.className = "visually-hidden";
    budgetLive.setAttribute("role", "status");
    budgetLive.setAttribute("aria-live", "polite");
    budgetLive.setAttribute("aria-atomic", "true");

    totalsBox.append(homeRow, destRow, budgetNote);

    // Export controls
    const exportWrap = document.createElement("div");
    exportWrap.className = "export-actions";

    const exportTxtBtn = document.createElement("button");
    exportTxtBtn.type = "button";
    exportTxtBtn.className = "button button--primary";
    exportTxtBtn.disabled = true;
    exportTxtBtn.append(createIcon("download", { size: 18 }));
    const txtSpan = document.createElement("span");
    txtSpan.textContent = "Export budget summary";
    exportTxtBtn.append(txtSpan);

    const exportCsvBtn = document.createElement("button");
    exportCsvBtn.type = "button";
    exportCsvBtn.className = "button button--secondary";
    exportCsvBtn.disabled = true;
    exportCsvBtn.append(createIcon("download", { size: 18 }));
    const csvSpan = document.createElement("span");
    csvSpan.textContent = "Export as CSV";
    exportCsvBtn.append(csvSpan);

    exportWrap.append(exportTxtBtn, exportCsvBtn);

    const exportHint = document.createElement("p");
    exportHint.className = "field__hint";
    exportHint.id = "export-hint";
    exportHint.textContent = "Enter a daily budget and number of days to enable export.";

    const exportStatus = document.createElement("p");
    exportStatus.className = "visually-hidden";
    exportStatus.setAttribute("role", "status");
    exportStatus.setAttribute("aria-live", "polite");

    this.budgetContainer.append(grid, totalsBox, budgetLive, exportWrap, exportHint, exportStatus);

    this.dailyInput = dailyInput;
    this.dailyLabel = dailyLabel;
    this.dailyError = dailyError;
    this.daysInput = daysInput;
    this.daysError = daysError;
    this.homeRowLabel = homeRowLabel;
    this.homeRowVal = homeRowVal;
    this.destRowLabel = destRowLabel;
    this.destRowVal = destRowVal;
    this.budgetNote = budgetNote;
    this.budgetLiveEl = budgetLive;
    this.exportTxtBtn = exportTxtBtn;
    this.exportCsvBtn = exportCsvBtn;
    this.exportHint = exportHint;
    this.exportStatus = exportStatus;

    const handleInput = () => {
      const check = validateBudgetInputs({ dailyBudget: dailyInput.value, days: daysInput.value });
      if (!check.errors.dailyBudget) {
        dailyInput.removeAttribute("aria-invalid");
        dailyInput.removeAttribute("aria-describedby");
        dailyError.hidden = true;
      }
      if (!check.errors.days) {
        daysInput.removeAttribute("aria-invalid");
        daysInput.removeAttribute("aria-describedby");
        daysError.hidden = true;
      }
      this.#updateBudgetOutput(true);
    };

    dailyInput.addEventListener("input", handleInput);
    daysInput.addEventListener("input", handleInput);
    dailyInput.addEventListener("blur", () => {
      const check = validateBudgetInputs({ dailyBudget: dailyInput.value, days: daysInput.value });
      if (check.errors.dailyBudget) {
        dailyInput.setAttribute("aria-invalid", "true");
        dailyInput.setAttribute("aria-describedby", "daily-budget-error");
        dailyError.textContent = check.errors.dailyBudget;
        dailyError.hidden = false;
      }
    });
    daysInput.addEventListener("blur", () => {
      const check = validateBudgetInputs({ dailyBudget: dailyInput.value, days: daysInput.value });
      if (check.errors.days) {
        daysInput.setAttribute("aria-invalid", "true");
        daysInput.setAttribute("aria-describedby", "trip-days-error");
        daysError.textContent = check.errors.days;
        daysError.hidden = false;
      }
    });

    exportTxtBtn.addEventListener("click", () => this.#handleExport("txt"));
    exportCsvBtn.addEventListener("click", () => this.#handleExport("csv"));
  }

  getValidBudgetPayload() {
    if (!this.dailyInput || !this.daysInput) return null;
    const check = validateBudgetInputs({ dailyBudget: this.dailyInput.value, days: this.daysInput.value });
    if (!check.valid) return null;
    return {
      homeCurrency: this.homeCurrency,
      dailyBudget: check.dailyBudget,
      days: check.days,
      destinationCurrency: this.destinationCurrency,
    };
  }

  #updateBudgetOutput(announce = false) {
    if (!this.homeRowVal) return;

    this.dailyLabel.textContent = `Daily budget (${this.homeCurrency})`;
    this.homeRowLabel.textContent = `Total (${this.homeCurrency})`;
    this.destRowLabel.textContent = this.destinationCurrency ? `Total (${this.destinationCurrency})` : "Local total";

    const check = validateBudgetInputs({ dailyBudget: this.dailyInput.value, days: this.daysInput.value });
    const rate = this.currentRate;

    if (!check.valid) {
      this.homeRowVal.textContent = "—";
      this.destRowVal.textContent = "—";
      this.budgetNote.hidden = true;
      this.exportTxtBtn.disabled = true;
      this.exportCsvBtn.disabled = true;
      this.exportHint.hidden = false;
      return;
    }

    const totals = calculateBudget({ dailyBudget: check.dailyBudget, days: check.days, rate });
    const homeStr = formatMoney(totals.totalHome, this.homeCurrency);
    this.homeRowVal.textContent = homeStr;

    if (totals.totalDestination !== null && this.destinationCurrency) {
      const destStr = formatMoney(totals.totalDestination, this.destinationCurrency);
      this.destRowVal.textContent = destStr;
      this.budgetNote.hidden = true;
      if (announce) this.announceBudget(`Trip total: ${homeStr}, or ${destStr}`);
    } else {
      this.destRowVal.textContent = "Unavailable";
      if (this.destinationCurrency) {
        this.budgetNote.textContent = `No exchange rate is available for ${this.destinationCurrency}, so only the home-currency total is shown.`;
        this.budgetNote.hidden = false;
      }
      if (announce) this.announceBudget(`Trip total: ${homeStr}`);
    }

    this.exportTxtBtn.disabled = false;
    this.exportCsvBtn.disabled = false;
    this.exportHint.hidden = true;

    this.saveBudgetDebounced({
      homeCurrency: this.homeCurrency,
      dailyBudget: check.dailyBudget,
      days: check.days,
      destinationCurrency: this.destinationCurrency,
    });
  }

  #handleExport(format) {
    const check = validateBudgetInputs({ dailyBudget: this.dailyInput.value, days: this.daysInput.value });
    if (!check.valid) return;
    const rate = this.currentRate;
    const totals = calculateBudget({ dailyBudget: check.dailyBudget, days: check.days, rate });
    const updated = this.rateData?.updatedAt
      ? formatLocalDate(new Date(this.rateData.updatedAt))
      : formatLocalDate();

    const payload = {
      generatedAt: formatLocalDate(),
      countryName: this.country.name,
      countryCode: this.country.code,
      capital: this.country.capitals?.[0] || "",
      region: this.country.region,
      subregion: this.country.subregion,
      homeCurrency: this.homeCurrency,
      destinationCurrency: this.destinationCurrency,
      rate,
      dailyBudget: check.dailyBudget,
      days: check.days,
      totalHome: totals.totalHome,
      totalDestination: totals.totalDestination,
      ratesUpdated: updated,
    };

    if (format === "csv") {
      downloadFile(this.country.name, "csv", buildSummaryCsv(payload), "text/csv;charset=utf-8");
    } else {
      downloadFile(this.country.name, "txt", buildSummaryText(payload), "text/plain;charset=utf-8");
    }
    setStatus(this.exportStatus, "Summary downloaded");
  }
}
