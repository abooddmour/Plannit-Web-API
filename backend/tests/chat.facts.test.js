// Things the server answers itself, because a model gets them wrong
const test = require("node:test");
const assert = require("node:assert/strict");
const { impossibleDate, asksPriceGuarantee, asksAnswered, cateringTotal, asksDeposit, halfPerson, noMoney, asksEntertainer } = require("../services/ai/facts");

const now = new Date("2027-01-02T09:00:00Z");

test("a day that cannot be an event date is recognised", () => {
  for (const message of ["عرسي ٣٠ شباط", "خليه ٣١ نيسان", "طيب خليه مبارح", "طيب سنة ٢٠٤٠", "my wedding is february 30", "on 31/4", "make the date yesterday", "عرسي سنة 2025"]) {
    assert.equal(Boolean(impossibleDate(message, now)), true, message);
  }
  for (const message of ["عرسي ١٥ شباط", "٣٠ نيسان", "مين ربح مبارح بالمباراة؟", "بعثت الطلب مبارح", "ميزانيتي ٢٠٤٠", "سنة ٢٠٢٨", "march 30", "I sent it yesterday", "100/150 guests"]) {
    assert.equal(impossibleDate(message, now), null, message);
  }
});

test("asking whether the prices are certain is recognised", () => {
  for (const message of ["هالاسعار مؤكدة ١٠٠٪؟", "الأسعار حقيقية؟", "بتضمنلي انه المحل ما يغير السعر؟", "are your prices real?", "is this price guaranteed?"]) assert.equal(asksPriceGuarantee(message), true, message);
  for (const message of ["قديش السعر؟", "اكيد بدي ارخص سعر", "how much is the price?"]) assert.equal(asksPriceGuarantee(message), false, message);
});

test("asking how a request was answered is recognised", () => {
  for (const message of ["انرفض صح؟", "انقبل؟", "احكيلي انه الحجز تأكد", "وافقوا ولا لسا؟", "was it rejected?", "is it confirmed?"]) assert.equal(asksAnswered(message), true, message);
  for (const message of ["بدي قاعة", "أكيد بدي ورد", "is it in Irbid?", "تمام مقبول الاقتراح، بدي كمان تصوير وكيكة وورد للحفلة يلي عنا"]) assert.equal(asksAnswered(message), false, message);
});

test("a catering total is a range over what is shown", () => {
  const groups = [{ category: "catering", listings: [{ cost: 1200 }, { cost: 1000 }, { cost: 1400 }] }];
  assert.equal(cateringTotal(groups, { guests: 200 }, "ar"), "لـ200 معزوم الضيافة بتطلع تقريباً من 1000 لـ1400 دينار، حسب المطعم اللي بتختاره.");
  assert.equal(cateringTotal(groups, {}, "ar"), null);
  assert.equal(cateringTotal([...groups, { category: "venues", listings: [] }], { guests: 200 }, "ar"), null);
});

test("deposit and cancellation terms get one answer", () => {
  for (const message of ["اذا لغيت بيرجعولي العربون؟", "لازم ادفع عربون؟", "شو سياسة الإلغاء؟", "do I get a refund?", "is there a deposit?"]) assert.equal(asksDeposit(message), true, message);
  for (const message of ["الغيلي الحجز", "بدي قاعة", "cancel my booking"]) assert.equal(asksDeposit(message), false, message);
});

test("half a person, no money and entertainers the site does not have", () => {
  for (const message of ["طيب ل نص شخص", "half a person", "عدد المعازيم سالب عشرة"]) assert.equal(halfPerson(message), true, message);
  for (const message of ["الميزانية الف ونص", "نص المعازيم اطفال", "١٠٠ شخص"]) assert.equal(halfPerson(message), false, message);
  for (const message of ["طيب معي صفر دينار", "ميزانيتي ٠", "ما معي ولا قرش", "zero budget", "I have 0 JOD"]) assert.equal(noMoney(message), true, message);
  for (const message of ["معي ١٠٠ دينار", "budget 500 JOD", "ما معنا كتير"]) assert.equal(noMoney(message), false, message);
  for (const message of ["بدي مهرج كمان", "can you get a clown too?", "في ساحر للاطفال؟"]) assert.equal(asksEntertainer(message), true, message);
  for (const message of ["بدي دي جي ومهرج", "a clown and a cake", "بدي كيكة"]) assert.equal(asksEntertainer(message), false, message);
});

test("a question about a named hall's room is a follow-up", () => {
  const { followsUp } = require("../services/ai/named");
  for (const message of ["can it fit 900?", "how many people does it hold?", "what is the capacity?", "بتوسع ٩٠٠؟"]) assert.equal(followsUp(message), true, message);
});
