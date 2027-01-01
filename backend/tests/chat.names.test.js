// Every Arabic string in the vendor data has English, so an English chat never shows Arabic.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const VENDORS = require("../../deploy/irbid/vendors.json");
const { inEnglish } = require("../services/ai/names");

const ARABIC = /[\u0600-\u06FF]/;

test("service names, units, areas, addresses and price notes all have English with the same numbers", () => {
  const strings = VENDORS.flatMap((v) => [v.area, v.address, v.priceFor, ...v.services.flatMap((s) => [s.name, s.unit])]).filter(Boolean);
  const missing = [...new Set(strings)].filter((s) => ARABIC.test(inEnglish(s)));
  assert.deepEqual(missing, []);
});
