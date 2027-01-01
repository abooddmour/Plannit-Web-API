const test = require("node:test");
const assert = require("node:assert");
const { priceAnswer } = require("../services/ai/prices");
const { costOf } = require("../services/ai/recommend");

const listing = (id, slug, price, rating, services, pricingType = "STARTING_FROM") => ({
  id, titleAr: `محل ${id}`, titleEn: `Shop ${id}`, category: { slug }, priceAmount: price, priceMin: null,
  pricingType, rating, services, priceApproximate: true,
});
const row = (name, min, max, unit = "للخدمة") => ({ name, min, max, unit });
const LISTINGS = [
  listing("a", "beauty-makeup", 150, 4.9, [row("مكياج سهرة", 25, 40), row("تسريحة", 15, 30)]),
  listing("b", "beauty-makeup", 200, 4.1, [row("مكياج سهرة", 20, 30)]),
  listing("v1", "venues", 300, 4, []),
  listing("v2", "venues", 500, 4.5, []),
  listing("v3", "venues", 900, 4.2, []),
  listing("c", "catering", 6, 4.8, [row("وجبة منسف لحم (فردي)", 6, 7, "للشخص")], "PER_PERSON"),
];
const ask = (message, language = "ar", details = {}) =>
  priceAnswer(message, details, language, { load: async () => LISTINGS, costOf });

test("a service asked about by name is priced from each business, cheapest first", async () => {
  const [group] = await ask("قديش مكياج السهرة؟");
  assert.ok(group.note.indexOf("محل b") < group.note.indexOf("محل a"));
  assert.match(group.note, /25–40/);
  assert.match(group.note, /تقدير عام/);
  assert.match(group.note, /تقريبية/);
  assert.equal(group.listings[0].cost, 20);
  assert.equal(group.name, undefined, "a price answer is not shown as a plan");
});

test("a section asked about shows three levels", async () => {
  const [group] = await ask("قديش أسعار القاعات؟");
  for (const level of ["اقتصادي: 300", "متوسط: 500", "فاخر: 900"]) assert.ok(group.note.includes(level), group.note);
  assert.equal(group.listings.length, 3);
});

test("per person prices are multiplied by the guests", async () => {
  const [group] = await ask("how much is lamb mansaf?", "en", { guests: 200 });
  assert.match(group.note, /200 people: 1200–1400/);
});

test("other messages are left alone", async () => {
  for (const message of ["بدي عرس وميزانيتي 2000", "قديش المجموع؟", "مرحبا", "قديش عمرك؟"]) {
    assert.equal(await ask(message), null, message);
  }
});

test("a business's own price list reads in English", () => {
  const { factsAbout } = require("../services/ai/named");
  const shop = listing("a", "beauty-makeup", 150, 4.9, [row("مكياج سهرة", 25, 40)]);
  const { note } = factsAbout(shop, {}, new Set(), "en", "how much is evening makeup?");
  assert.doesNotMatch(note, /مكياج/);
  assert.match(note, /25–40 JOD/);
});

test("asking for a barber is not answered with women's salons", async () => {
  for (const message of ["بدي حلاق للعريس", "do you have a barber?"]) {
    const [group] = await ask(message, message.startsWith("do") ? "en" : "ar");
    assert.equal(group.listings.length, 0, message);
    assert.match(group.note, /حلاقة رجالي|men's barbers/);
  }
});
