import test from "node:test";
import assert from "node:assert/strict";
import {
  convert,
  calculateBudget,
  validateAmountInput,
  validateBudgetInputs,
} from "../src/js/CurrencyConverter.mjs";
import { buildSummaryText, buildSummaryCsv } from "../src/js/export.mjs";

test("convert handles both directions and rejects invalid inputs", () => {
  assert.equal(convert(100, 150, "toDestination"), 15000);
  assert.equal(convert(15000, 150, "toHome"), 100);
  assert.equal(convert(0, 150, "toDestination"), 0);
  assert.equal(convert(100, 0, "toDestination"), null);
  assert.equal(convert(100, -5, "toDestination"), null);
  assert.equal(convert(Number.NaN, 150, "toDestination"), null);
  assert.equal(convert(Number.POSITIVE_INFINITY, 150, "toDestination"), null);
});

test("calculateBudget computes home and destination totals", () => {
  const res = calculateBudget({ dailyBudget: 80, days: 7, rate: 150.2 });
  assert.equal(res.totalHome, 560);
  assert.equal(Math.round(res.totalDestination), 84112);

  const noRate = calculateBudget({ dailyBudget: 80, days: 7, rate: null });
  assert.equal(noRate.totalHome, 560);
  assert.equal(noRate.totalDestination, null);

  assert.equal(calculateBudget({ dailyBudget: 0, days: 7, rate: 150 }), null);
  assert.equal(calculateBudget({ dailyBudget: 80, days: 366, rate: 150 }), null);
});

test("validateAmountInput and validateBudgetInputs return specific traveler messages", () => {
  assert.equal(validateAmountInput("").error, "Enter an amount.");
  assert.equal(validateAmountInput("abc").error, "Enter a number, like 100 or 49.99.");
  assert.equal(validateAmountInput("-5").error, "The amount can't be negative.");
  assert.equal(validateAmountInput("100").valid, true);

  assert.equal(validateBudgetInputs({ dailyBudget: "0", days: "7" }).errors.dailyBudget, "The daily budget must be more than 0.");
  assert.equal(validateBudgetInputs({ dailyBudget: "80", days: "7.5" }).errors.days, "Use a whole number of days, like 7.");
  assert.equal(validateBudgetInputs({ dailyBudget: "80", days: "366" }).errors.days, "Choose between 1 and 365 days.");
  assert.equal(validateBudgetInputs({ dailyBudget: "80", days: "7.0" }).valid, true);
});

test("buildSummaryText and buildSummaryCsv format data safely", () => {
  const sample = {
    generatedAt: "2026-11-29",
    countryName: "=Japan",
    countryCode: "JPN",
    capital: "Tokyo",
    region: "Asia",
    subregion: "Eastern Asia",
    homeCurrency: "USD",
    destinationCurrency: "JPY",
    rate: 150.2,
    dailyBudget: 80,
    days: 7,
    totalHome: 560,
    totalDestination: 84112,
    ratesUpdated: "2026-11-29",
  };

  const txt = buildSummaryText(sample);
  assert.match(txt, /Rates By Exchange Rate API/);
  assert.match(txt, /560\.00 USD/);

  const csv = buildSummaryCsv(sample);
  assert.equal(csv.startsWith("\uFEFF"), true);
  assert.match(csv, /"'=Japan"/); // formula injection protection
  assert.equal(csv.includes("\r\n"), true);
});
