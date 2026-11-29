import test from "node:test";
import assert from "node:assert/strict";
import { Favorites } from "../src/js/favorites.mjs";

function createFakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test("Favorites adds, prevents duplicates, removes, and updates budgets", () => {
  const fav = new Favorites({ storage: createFakeStorage(), key: "fav" });
  assert.equal(fav.count, 0);

  assert.equal(fav.add({ code: "JPN", name: "Japan", flagUrl: "https://example.com/jp.png" }), true);
  assert.equal(fav.add({ code: "JPN", name: "Japan", flagUrl: "https://example.com/jp.png" }), false);
  assert.equal(fav.has("jpn"), true);
  assert.equal(fav.count, 1);

  assert.equal(fav.updateBudget("JPN", { homeCurrency: "USD", dailyBudget: 80, days: 7 }), true);
  assert.equal(fav.list()[0].budget.days, 7);

  assert.equal(fav.remove("JPN"), true);
  assert.equal(fav.remove("JPN"), false);
  assert.equal(fav.count, 0);
});

test("Favorites drops corrupt stored data and enforces the 50-item cap", () => {
  const store = createFakeStorage();
  store.setItem("fav", "{broken-json");
  const fav = new Favorites({ storage: store, key: "fav", maxItems: 2 });
  assert.equal(fav.count, 0);

  assert.equal(fav.add({ code: "AAA", name: "Alpha" }), true);
  assert.equal(fav.add({ code: "BBB", name: "Beta" }), true);
  assert.equal(fav.add({ code: "CCC", name: "Gamma" }), false);
  assert.equal(fav.count, 2);
});
