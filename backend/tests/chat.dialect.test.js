// Jordanian dialect: what the server reads itself, whichever model answers.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readRequest, readEvent, readCorrection, asksTotal, asksToBook } = require("../services/ai/intent");
const { applyUpdates, spokenDay } = require("../services/ai/details");
const { tidyReply } = require("../services/ai/tidy");
const { asksCheaper, followsUp, asksContact } = require("../services/ai/named");
const { createRouter } = require("../services/ai/router");

test("the occasion is read from everyday ways of saying it", () => {
  assert.equal(readEvent("مرحبا يا كبير، خطبتي قربت ومش عارف من وين ابلش"), "engagement");
  assert.equal(readEvent("بدي ارتب لعرس"), "wedding");
  assert.equal(readEvent("بدنا نسوي عيد ميلاد"), "birthday");
  assert.equal(readEvent("ناويين نعمل كتب كتاب"), "katb_kitab");
  assert.equal(readEvent("قديش القاعة للعرس؟"), null);
  assert.equal(readCorrection("لا قصدي مش عرس، كتب كتاب"), "katb_kitab");
});

test("food, totals, cheaper asks and booking asks are recognised", () => {
  assert.deepEqual(readRequest("والناس بدها توكل").services, ["catering"]);
  assert.deepEqual(readRequest("انسى الورد").services, []);
  assert.equal(asksTotal("قديش الحساب هيك؟"), true);
  assert.equal(asksCheaper("شو هالغلا!"), true);
  assert.equal(asksCheaper("مش غالي"), false);
  assert.equal(asksToBook("طيب احجزلي ياها"), true);
  assert.equal(asksToBook("كيف بحجز؟"), false);
});

test("changing the day moves the saved date, and 'next' still counts from today", () => {
  const now = new Date("2027-01-01T09:00:00Z"); // a Friday
  const saved = { date: "2027-01-08" };
  const say = (message, weekday) => applyUpdates(saved, { date: { weekday } }, now, message).date;
  assert.equal(say("بطلت، خليها السبت", "saturday"), "2027-01-09");
  assert.equal(say("خليها الخميس", "thursday"), "2027-01-07");
  assert.equal(say("أجلها للسبت", "saturday"), "2027-01-09");
  assert.equal(say("خليها السبت الجاي", "saturday"), "2027-01-02");
  assert.equal(say("السبت", "saturday"), "2027-01-02");
});

test("an Arabic reply is cleaned of English names and foreign phrasing", () => {
  assert.equal(tidyReply("شوف تحت قوائم ال catering"), "شوف تحت قوائم الضيافة");
  assert.equal(tidyReply("جرب خدمات الـbeauty‑makeup"), "جرب خدمات المكياج");
  assert.equal(tidyReply("حسناً، ٨ يناير"), "تمام، ٨ كانون الثاني");
  assert.equal(tidyReply("ما عدد المعازيم؟"), "قديش عدد المعازيم؟");
  assert.equal(tidyReply("فيك تختار قاعة"), "تقدر تختار قاعة");
  assert.equal(tidyReply("Catering for March is below."), "Catering for March is below.");
});

test("a preferred provider answers first and the others back it up", async () => {
  const calls = [];
  let failing = "";
  const router = createRouter([[{ provider: "groq", model: "a" }], [{ provider: "gemini", model: "b" }]], {
    log: () => {},
    call: async (target) => {
      calls.push(target.provider);
      if (target.provider === failing) throw new Error("down");
      return "ok";
    },
  });
  await router.complete([], { prefer: "gemini" });
  failing = "gemini";
  await router.complete([], { prefer: "gemini" });
  assert.deepEqual(calls, ["gemini", "gemini", "groq"]);
});

test("another occasion starts clean, a correction keeps what was said, and بكرا is recorded", () => {
  const now = new Date("2027-01-01T09:00:00Z");
  const jaha = { eventType: "jaha", date: "2027-01-08", services: ["catering"], guests: 120 };
  const second = applyUpdates(jaha, { eventType: "katb_kitab", guests: 50 }, now, "وبعدها كتب كتاب بشهر ٤، ٥٠ شخص");
  assert.deepEqual(second, { eventType: "katb_kitab", guests: 50 });
  const corrected = applyUpdates(jaha, { eventType: "katb_kitab" }, now, "لا قصدي كتب كتاب");
  assert.equal(corrected.date, "2027-01-08");
  assert.deepEqual(spokenDay("احجزلي اياها بكرا"), { inDays: 1 });
  assert.deepEqual(spokenDay("بعد بكرا"), { inDays: 2 });
  assert.equal(spokenDay("مش بكرا"), null);
});

test("a short follow-up is about the business just named", () => {
  assert.equal(followsUp("شو رقمهم؟"), true);
  assert.equal(followsUp("وين مكانهم"), true);
  assert.equal(followsUp("بدي قاعة"), false);
});

test("asking for a number by name is a contact question", () => {
  assert.equal(asksContact("شو رقم صالة قصر النخيل؟"), true);
  assert.equal(asksContact("وين محل الورد"), true);
  assert.equal(asksContact("بدي رقمين"), false);
});
