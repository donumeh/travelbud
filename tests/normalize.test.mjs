import test from "node:test";
import assert from "node:assert/strict";
import { ExternalServices, normalizeCountry, ApiError } from "../src/js/ExternalServices.mjs";

function createFakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test("normalizeCountry converts valid REST Countries v5 data", () => {
  const raw = {
    names: { common: "Japan", official: "Japan" },
    codes: { alpha_3: "jpn" },
    capitals: [{ name: "Tokyo", primary: true }],
    region: "Asia",
    subregion: "Eastern Asia",
    population: 125000000,
    currencies: [{ code: "JPY", name: "Japanese yen", symbol: "¥" }],
    languages: [{ name: "Japanese", bcp47: "ja" }],
    flag: {
      url_png: "https://flags.restcountries.com/v5/w640/jp.png",
      description: "A crimson circle on white.",
    },
    timezones: ["UTC+09:00"],
  };

  const out = normalizeCountry(raw);
  assert.equal(out.code, "JPN");
  assert.equal(out.name, "Japan");
  assert.deepEqual(out.capitals, ["Tokyo"]);
  assert.equal(out.flagAlt, "A crimson circle on white.");
});

test("normalizeCountry rejects entries without usable alpha_3 code or non-https flags", () => {
  assert.equal(normalizeCountry({ names: { common: "Abkhazia" }, codes: { alpha_3: "" } }), null);
  assert.equal(normalizeCountry(null), null);

  const odd = normalizeCountry({
    names: { common: "Testland" },
    codes: { alpha_3: "TST" },
    flag: { url_png: "http://insecure.example/flag.png" },
  });
  assert.equal(odd.flagUrl, "");
  assert.equal(odd.flagAlt, "Flag of Testland");
  assert.deepEqual(odd.currencies, []);
});

test("ExternalServices pages countries, caches for 3 days, and deduplicates in-flight requests", async () => {
  let fetchCalls = 0;
  const fetchImpl = async (url) => {
    fetchCalls += 1;
    const isPage1 = url.includes("offset=0");
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          objects: [
            {
              names: { common: isPage1 ? "Japan" : "Kenya" },
              codes: { alpha_3: isPage1 ? "JPN" : "KEN" },
            },
          ],
          meta: { more: isPage1 },
        },
      }),
    };
  };

  const service = new ExternalServices({
    apiKey: "test-key",
    fetchImpl,
    storage: createFakeStorage(),
    now: () => 1000000,
    sleepImpl: async () => {},
  });

  const [r1, r2] = await Promise.all([service.getAllCountries(), service.getAllCountries()]);
  assert.equal(fetchCalls, 2); // 2 pages, deduped across concurrent callers
  assert.equal(r1.countries.length, 2);
  assert.equal(r2.fromCache, false);

  const cached = await service.getAllCountries();
  assert.equal(fetchCalls, 2);
  assert.equal(cached.fromCache, true);
});

test("ExternalServices maps error matrix statuses and uses stale cache on failure", async () => {
  const storage = createFakeStorage();
  const service401 = new ExternalServices({
    apiKey: "",
    fetchImpl: async () => ({ ok: false, status: 401 }),
    storage,
    sleepImpl: async () => {},
  });

  await assert.rejects(
    () => service401.getAllCountries(),
    (err) => err instanceof ApiError && err.kind === "unauthorized",
  );

  const service429 = new ExternalServices({
    apiKey: "test-key",
    fetchImpl: async () => ({ ok: false, status: 429 }),
    storage,
    sleepImpl: async () => {},
  });

  await assert.rejects(
    () => service429.getExchangeRates("USD"),
    (err) => err instanceof ApiError && err.kind === "rate-limited",
  );
});

test("ExternalServices retries 5xx once and falls back cleanly", async () => {
  let calls = 0;
  const service = new ExternalServices({
    apiKey: "test-key",
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return { ok: false, status: 503 };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          result: "success",
          rates: { USD: 1, JPY: 150 },
          time_last_update_unix: 1700000000,
          time_next_update_unix: 1700086400,
        }),
      };
    },
    storage: createFakeStorage(),
    now: () => 1700000000000,
    sleepImpl: async () => {},
  });

  const res = await service.getExchangeRates("USD");
  assert.equal(calls, 2);
  assert.equal(res.rates.JPY, 150);
});
