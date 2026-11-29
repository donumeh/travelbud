/**
 * export.mjs — Builds plain-text and CSV trip budget summaries and triggers browser downloads.
 * Exports: buildSummaryText, buildSummaryCsv, downloadFile, formatLocalDate.
 */

import { formatMoney, slugify } from "./utils.mjs";

/**
 * Formats a Date as local YYYY-MM-DD.
 * @param {Date} [date=new Date()]
 * @returns {string}
 */
export function formatLocalDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Builds a human-readable plain-text budget summary.
 * @param {object} data
 * @returns {string}
 */
export function buildSummaryText(data) {
  const generated = data.generatedAt || formatLocalDate();
  const capital = data.capital || "Not available";
  const regionLine = [data.region, data.subregion].filter(Boolean).join(", ") || "Not available";
  const rateLine = Number.isFinite(data.rate) && data.destinationCurrency
    ? `1 ${data.homeCurrency} = ${data.rate.toFixed(4)} ${data.destinationCurrency} (rates updated ${data.ratesUpdated || generated})`
    : "No exchange rate available";
  const destTotal = Number.isFinite(data.totalDestination) && data.destinationCurrency
    ? formatMoney(data.totalDestination, data.destinationCurrency)
    : "Unavailable";

  return [
    "Travel Buddy — Trip Budget Summary",
    `Generated: ${generated}`,
    "",
    `Destination: ${data.countryName} (${data.countryCode})`,
    `Capital: ${capital}`,
    `Region: ${regionLine}`,
    "",
    `Home currency: ${data.homeCurrency}`,
    `Destination currency: ${data.destinationCurrency || "None listed"}`,
    `Exchange rate: ${rateLine}`,
    "",
    `Daily budget: ${formatMoney(data.dailyBudget, data.homeCurrency)}`,
    `Number of days: ${data.days}`,
    `Total in ${data.homeCurrency}: ${formatMoney(data.totalHome, data.homeCurrency)}`,
    data.destinationCurrency ? `Total in ${data.destinationCurrency}: ${destTotal}` : null,
    "",
    "Exchange rates: Rates By Exchange Rate API (https://www.exchangerate-api.com)",
    "Country data: REST Countries (https://restcountries.com)",
  ]
    .filter((line) => line !== null)
    .join("\n");
}

function escapeCsvCell(value) {
  let str = String(value ?? "");
  // Prefix formula-leading characters to prevent spreadsheet formula injection
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replaceAll('"', '""')}"`;
}

/**
 * Builds a UTF-8 BOM CSV budget summary with CRLF line endings.
 * @param {object} data
 * @returns {string}
 */
export function buildSummaryCsv(data) {
  const generated = data.generatedAt || formatLocalDate();
  const headers = [
    "generated_at",
    "country",
    "code",
    "capital",
    "region",
    "home_currency",
    "destination_currency",
    "rate",
    "daily_budget",
    "days",
    "total_home",
    "total_destination",
    "rates_updated",
  ];
  const row = [
    generated,
    data.countryName,
    data.countryCode,
    data.capital || "",
    [data.region, data.subregion].filter(Boolean).join(", "),
    data.homeCurrency,
    data.destinationCurrency || "",
    Number.isFinite(data.rate) ? data.rate.toFixed(4) : "",
    Number.isFinite(data.dailyBudget) ? data.dailyBudget.toFixed(2) : "",
    data.days,
    Number.isFinite(data.totalHome) ? data.totalHome.toFixed(2) : "",
    Number.isFinite(data.totalDestination) ? data.totalDestination.toFixed(2) : "",
    data.ratesUpdated || "",
  ];

  return `\uFEFF${headers.map(escapeCsvCell).join(",")}\r\n${row.map(escapeCsvCell).join(",")}\r\n`;
}

/**
 * Triggers a file download in the browser using a temporary Blob URL.
 * @param {string} countryName
 * @param {"txt"|"csv"} ext
 * @param {string} content
 * @param {string} mimeType
 */
export function downloadFile(countryName, ext, content, mimeType) {
  const slug = slugify(countryName);
  const filename = `travel-buddy-${slug}.${ext}`;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
