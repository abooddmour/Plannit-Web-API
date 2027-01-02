// The three things left open after the live check of 2 January 2027
const test = require("node:test");
const assert = require("node:assert/strict");
const { oneCake } = require("../services/ai/plan");
const { newOccasion } = require("../services/ai/intent");
const { totalAnswer } = require("../services/ai/honest");

const cake = { what: "كيكة خطوبة", pricingType: "STARTING_FROM", tier: null, services: [{ name: "كيكة خطوبة", min: 20, unit: "للقطعة" }, { name: "ضيافة للشخص", min: 0.75, unit: "للشخص" }] };

test("one cake is never passed off as enough for a hundred guests", () => {
  const note = oneCake(cake, 100);
  assert.match(note.ar, /كيكة وحدة/);
  assert.match(note.ar, /ما بيقول لكم شخص/);
  assert.match(note.ar, /0\.75 دينار للشخص.*75 دينار/);
  assert.match(note.en, /one cake/);
  assert.equal(oneCake(cake, 10), null);
  assert.equal(oneCake(cake, undefined), null);
  assert.equal(oneCake({ ...cake, what: "كيلو كنافة" }, 100), null);
  assert.doesNotMatch(oneCake({ ...cake, services: [] }, 100).ar, /للشخص/);
  assert.match(totalAnswer([{ listings: [{ cost: 20, oneCake: note }] }], { guests: 100 }, "ar"), /كيكة وحدة/);
});

test("whether a cake is enough is answered by the server, not guessed", () => {
  const { asksServings } = require("../services/ai/facts");
  for (const m of ["الكيكة بتكفي الكل؟", "القالب لكم شخص؟", "is one cake enough?", "how many people does the cake serve?"]) assert.equal(asksServings(m), true, m);
  for (const m of ["بدي كيكة بتكفي ١٠٠", "قديش الكيكة؟", "القاعة بتكفي ٣٠٠؟", "i want a cake for 20"]) assert.equal(asksServings(m), false, m);
});

test("another occasion, named by the customer, starts its own services", () => {
  assert.equal(newOccasion("بدنا خطوبة ١٠٠ شخص بميزانية ١٥٠٠", "baby-shower", "engagement"), true);
  assert.equal(newOccasion("i want a wedding for 200", "birthday", "wedding"), true);
  assert.equal(newOccasion("عيد ميلاد ابني بدي اعمله ٢٠ ولد", "wedding", "birthday"), true);
  assert.equal(newOccasion("مرتي ولدت وبدنا حفلة مولود", "wedding", "baby_shower"), true);
  assert.equal(newOccasion("وكمان بدنا حنا", "wedding", "henna"), false);
  assert.equal(newOccasion("بعد العرس بدنا عيد ميلاد", "wedding", "birthday"), false);
  for (const message of ["لا خطوبة", "قصدي بدنا خطوبة مش عرس", "بطلنا، بدنا عرس", "sorry i meant an engagement", "we changed our mind, we want a wedding"]) assert.equal(newOccasion(message, "birthday", "engagement"), false, message);
  assert.equal(newOccasion("بدنا خطوبة", "engagement", "engagement"), false);
  assert.equal(newOccasion("بدنا خطوبة", undefined, "engagement"), false);
  assert.equal(newOccasion("بدنا صوت وبس", "wedding", "party"), false);
});
