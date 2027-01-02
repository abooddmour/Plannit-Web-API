// Found in the daily live run of 2 January 2027
const test = require("node:test");
const assert = require("node:assert/strict");
const f = require("../services/ai/facts");
const { asksTotal, asksNewDate } = require("../services/ai/intent");
const { claimsBooking } = require("../services/ai/bookingGuard");
const { cheapestAnswer } = require("../services/ai/honest");

const yes = (fn, list) => list.forEach((m) => assert.equal(Boolean(fn(m)), true, m));
const no = (fn, list) => list.forEach((m) => assert.equal(Boolean(fn(m)), false, m));

test("questions about a venue's own rules", () => {
  yes(f.asksVenueRules, ["القاعة من اي ساعة لأي ساعة؟", "فيها تكييف وموقف سيارات؟", "مختلطة ولا منفصلة؟", "بسمحوا نجيب اكل من برا؟", "what time do the halls close?", "is there parking?", "can we bring our own food?", "are men and women separate?", "القاعة رجال ونسوان مع بعض ولا منفصله؟", "when does it open?"]);
  no(f.asksVenueRules, ["بدي قاعة فيها موقف ل ٢٠٠ شخص", "بدي سيارات", "أي ساعة بتوصل الزفة", "can you bring food and a dj"]);
});

test("money handling, invoices and commission", () => {
  yes(f.asksPayment, ["في فاتورة ضريبية؟", "بقدر احول المبلغ عن طريقكم؟", "can you send me an invoice?", "can I book from abroad and pay by card?", "بقدر ادفع بالفيزا؟"]);
  no(f.asksPayment, ["ابوي بقول ما بدفع اكتر من ٣٠٠", "قديش بدفع؟", "بدي كروت دعوة", "how much do I pay?"]);
  yes(f.asksCommission, ["شو بياخد الموقع مني عمولة؟", "do you take a commission?"]);
});

test("a funeral is not something the site arranges", () => {
  yes(f.asksFuneral, ["الله يرحمه جدي توفى وبدنا بيت عزا وقهوة سادة", "بدنا خيمة للعزاء", "catering for a funeral"]);
  no(f.asksFuneral, ["وداع العزوبية", "حفلة للعزاب", "عزيمة غدا"]);
});

test("money in euros or dollars becomes dinars", () => {
  assert.equal(f.foreignBudget("200 guests, around 6000 euros").jod, 4500);
  assert.equal(f.foreignBudget("ميزانيتي ٢٠٠٠ دولار").jod, 1420);
  assert.equal(f.foreignBudget("budget $1,000").jod, 710);
  assert.equal(f.foreignBudget("ميزانيتي 500 دينار"), null);
});

test("what did I tell you is answered from what was kept", () => {
  assert.equal(f.recall("طيب قديش كنت حاكيلك عدد المعازيم؟", { guests: 180, budget: 2000 }, "ar"), "حكيتلي 180 معزوم، وميزانيتك 2000 دينار.");
  assert.equal(f.recall("what did I say my budget was?", {}, "en"), "You have not told me the guests or the budget yet.");
  assert.equal(f.recall("حكيتلك ٢٠٠ معزوم", { guests: 180 }, "ar"), null);
});

test("a doubled letter still asks for the total", () => yes(asksTotal, ["قديش المجموعع", "المجمووع؟"]));

test("changing it to another day is a change", () => yes(asksNewDate, ["بدي اغيره ليوم تاني", "ممكن نغيرها ليوم ثاني؟"]));

test("promising to edit or chase a request is never shown", () => {
  yes(claimsBooking, ["ممكن تغير التاريخ. اكتب التاريخ الجديد، وأنا أحدّث لك.", "وإن لسا معلّق بساوي معاهم.", "رح أتواصل معهم وأرد عليك."]);
  no(claimsBooking, ["أول شي بحدد العدد", "تواصل معهم على رقمهم"]);
});

test("a count of people is not a date", () => {
  const updates = { date: { day: 25, month: 2 } };
  f.readHeadCount("٢٥ شب", updates);
  assert.deepEqual(updates, { guests: 25 });
  const other = { date: { day: 25, month: 2 } };
  f.readHeadCount("٢٥ شباط", other);
  assert.ok(other.date);
});

test("cancel it, with nothing else said", () => {
  yes(f.asksCancelIt, ["الغيه", "طيب الغيها", "cancel it"]);
  no(f.asksCancelIt, ["الغي الكيك", "cancel the cake"]);
  yes(claimsBooking, ["تمام، لغيته.", "أكيد، تم الإلغاء."]);
  no(claimsBooking, ["ما لغيته، افتح «حجوزاتي»"]);
});

test("the cheapest plan says when it is still over the budget", () => {
  const groups = [{ listings: [{ cost: 373 }] }];
  assert.match(cheapestAnswer(groups, "ar", 150), /فوق ميزانيتك بـ 223/);
  assert.doesNotMatch(cheapestAnswer(groups, "ar", 500), /فوق/);
});
