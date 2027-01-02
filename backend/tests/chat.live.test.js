// Found on the live site on 2 January 2027
const test = require("node:test");
const assert = require("node:assert/strict");
const f = require("../services/ai/facts");
const { spokenDay } = require("../services/ai/details");
const { nothingShown } = require("../services/ai/honest");

test("asking whether it was cancelled is answered with the request's status", () => {
  for (const message of ["انلغى؟", "طيب انلغى ولا لا؟", "is it cancelled?"]) assert.equal(f.asksAnswered(message), true, message);
  assert.equal(f.asksAnswered("بدي قاعة"), false);
});

test("a count of people is reported, so a reply reading it as a month is dropped", () => {
  const updates = {};
  assert.equal(f.readHeadCount("٢٥ شب", updates), true);
  assert.equal(f.readHeadCount("٢٥ شباط", {}), false);
});

test("asking whether a hall holds a number does not change the guests", () => {
  for (const message of ["صالة قصر العلا بتوسع ٩٠٠؟", "can it fit 900?"]) assert.equal(f.asksCapacity(message), true, message);
  for (const message of ["بدي قاعة بتوسع ٢٠٠", "we need a hall that can hold 200"]) assert.equal(f.asksCapacity(message), false, message);
});

test("in a week or two is a date", () => {
  assert.deepEqual(spokenDay("بعد اسبوعين"), { inDays: 14 });
  assert.deepEqual(spokenDay("الحفلة بعد أسبوع"), { inDays: 7 });
  assert.equal(spokenDay("بعد اسبوعين من العيد"), null);
});

test("services announced with nothing shown are replaced", async () => {
  const said = await nothingShown({
    reply: "تمام، 700 دينار ميزانية معقولة. هدول خدمات أساسية ممكن تحتاجها، شوف شو ببالك منها؟",
    message: "معنا ٧٠٠ ليرة", updates: { budget: 700 }, details: { eventType: "retirement", guests: 80, budget: 700 }, language: "ar",
  });
  assert.match(said, /اختار الخدمات/);
});
