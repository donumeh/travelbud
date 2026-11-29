import test from "node:test";
import assert from "node:assert/strict";
import {
  debounce,
  getParam,
  getStorage,
  setStorage,
  removeStorage,
  formatCompact,
  formatMoney,
  parseAmount,
  isValidCode,
  escapeHtml,
  clamp,
  slugify,
  filterCountries,
  sortCountries,
} from "../src/js/utils.mjs";

function createFakeStorage({ failWrite = false } = {}) {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (failWrite) throw new Error("QuotaExceededError");
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k),
  };
}

test("parseAmount accepts valid numbers with commas and rejects invalid inputs", () => {
  assert.equal(parseAmount("100"), 100);
  assert.equal(parseAmount("1,234.50"), 1234.5);
  assert.equal(parseAmount("0"), 0);
  assert.equal(parseAmount(""), null);
  assert.equal(parseAmount("abc"), null);
  assert.equal(parseAmount("-5"), null);
  assert.equal(parseAmount("Infinity"), null);
  assert.equal(parseAmount("9999999999999"), null);
});

test("formatCompact formats millions cleanly", () => {
  assert.equal(formatCompact(125000000), "125M");
  assert.equal(formatCompact(null), "");
});

test("formatMoney adapts decimal places by magnitude", () => {
  assert.equal(formatMoney(80, "USD"), "80.00 USD");
  assert.equal(formatMoney(15020, "JPY"), "15,020 JPY");
  assert.equal(formatMoney(0.0067, "USD"), "0.0067 USD");
});

test("isValidCode validates 3 uppercase letters", () => {
  assert.equal(isValidCode("JPN"), true);
  assert.equal(isValidCode("jpn"), false);
  assert.equal(isValidCode("JP"), false);
  assert.equal(isValidCode("123"), false);
});

test("getParam reads query parameters safely", () => {
  assert.equal(getParam("code", "?code=JPN&foo=bar"), "JPN");
  assert.equal(getParam("missing", "?code=JPN"), null);
});

test("storage helpers handle valid, corrupt, and blocked storage", () => {
  const store = createFakeStorage();
  assert.equal(setStorage("k", { a: 1 }, store), true);
  assert.deepEqual(getStorage("k", null, store), { a: 1 });
  store.setItem("bad", "{not-json");
  assert.deepEqual(getStorage("bad", ["fallback"], store), ["fallback"]);
  assert.equal(removeStorage("k", store), true);
  assert.equal(getStorage("k", "empty", store), "empty");

  const blocked = createFakeStorage({ failWrite: true });
  assert.equal(setStorage("k", 1, blocked), false);
});

test("escapeHtml and slugify sanitize untrusted strings", () => {
  assert.equal(escapeHtml('<script>"x"</script>'), "&lt;script&gt;&quot;x&quot;&lt;/script&gt;");
  assert.equal(slugify("Côte d'Ivoire"), "cote-d-ivoire");
});

test("clamp bounds numbers within range", () => {
  assert.equal(clamp(15, 0, 11), 11);
  assert.equal(clamp(-3, 0, 11), 0);
});

test("debounce delays execution and supports cancel", async () => {
  let calls = 0;
  const fn = debounce(() => {
    calls += 1;
  }, 30);
  fn();
  fn();
  assert.equal(calls, 0);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(calls, 1);

  fn();
  fn.cancel();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(calls, 1);
});

test("filterCountries and sortCountries handle accents, capitals, regions, and null populations", () => {
  const sample = [
    { name: "Japan", officialName: "Japan", capitals: ["Tokyo"], region: "Asia", population: 125000000 },
    { name: "Côte d'Ivoire", officialName: "Republic of Côte d'Ivoire", capitals: ["Yamoussoukro"], region: "Africa", population: 28000000 },
    { name: "Antarctica", officialName: "Antarctica", capitals: [], region: "Antarctic", population: null },
  ];

  assert.equal(filterCountries(sample, { query: "tokyo" }).length, 1);
  assert.equal(filterCountries(sample, { query: "ivoire" }).length, 1);
  assert.equal(filterCountries(sample, { query: "(" }).length, 0);
  assert.equal(filterCountries(sample, { region: "Asia" })[0].name, "Japan");

  const byPop = sortCountries(sample, "population-desc");
  assert.equal(byPop[0].name, "Japan");
  assert.equal(byPop[2].name, "Antarctica");
});
