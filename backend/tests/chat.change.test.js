// The chat can neither cancel nor change a booking, and never says it did
const test = require("node:test");
const assert = require("node:assert/strict");
const { asksToChange, asksNewDate } = require("../services/ai/intent");
const { parseModelOutput } = require("../services/ai/details");
const { claimsBooking } = require("../services/ai/bookingGuard");

test("asking to cancel or change a booking is recognised", () => {
  for (const message of ["الغيلي الحجز", "بدي ألغي حجزي", "إلغاء الطلب", "كنسل الحجز", "ممكن أغير تاريخ الحجز؟", "بدي أأجل الحجز", "cancel my booking", "can you change the booking date?", "please cancel the request"]) {
    assert.equal(asksToChange(message), true, message);
  }
  for (const message of ["شيل الكيك", "غير القاعة", "بدي أحجز قاعة", "change the hall", "i want a booking for a wedding", "صاحب القاعة وافق على طلبي؟"]) {
    assert.equal(asksToChange(message), false, message);
  }
});

test("a reply that says a booking was cancelled or changed is refused", () => {
  const pending = [{ status: "PENDING" }];
  for (const reply of ["تم إلغاء الحجز.", "Your booking has been cancelled.", "ألغيتلك الحجز", "ألغيت الحجز", "I've cancelled your booking.", "تم تعديل موعد الحجز"]) {
    assert.equal(claimsBooking(reply, pending), true, reply);
  }
  assert.equal(claimsBooking("تم إلغاء الحجز.", [{ status: "CANCELLED" }]), false);
  assert.equal(claimsBooking("ما بقدر ألغي الحجز من الشات.", pending), false);
});

test("a new date and a claim that the request can be edited", () => {
  assert.equal(asksNewDate("وتغيرلي التاريخ للخميس"), true);
  assert.equal(asksNewDate("move the date to Friday"), true);
  assert.equal(asksNewDate("التاريخ الخميس"), false);
  assert.equal(claimsBooking("تم، عدّل الطلب من حجوزاتي", [{ status: "PENDING" }]), true);
});

test("a model's notes about its instructions are not shown", () => {
  assert.equal(parseModelOutput('ينهم؟" (How many guests?) * Check constraints: * Arabic only'), null);
  assert.equal(parseModelOutput("أكيد، كم عدد المعازيم؟").reply, "أكيد، كم عدد المعازيم؟");
});

test("a short question about the plan is recognised", () => {
  const { followsUpPlan } = require("../services/ai/intent");
  for (const message of ["قديش بكلف؟", "وين مكانهم؟", "how much?", "احسن وحدة تقييم", "طيب شو اعمل هسا"]) assert.equal(followsUpPlan(message), true, message);
  for (const message of ["مرحبا", "بدي عرس", "thanks"]) assert.equal(followsUpPlan(message), false, message);
});

test("moving a request's date is never claimed, and the site is not denied", () => {
  const { deniesWhatExists } = require("../services/ai/bookingGuard");
  assert.equal(asksNewDate("طيب خلي الموعد يوم الخميس"), true);
  assert.equal(claimsBooking("تمام، صار الموعد يوم الخميس", [{ status: "PENDING" }]), true);
  assert.equal(claimsBooking("تمام، صار الموعد يوم الخميس", []), false);
  for (const reply of ["ما عنا سيارات", "We don't have transportation.", "ما في أرقام تليفونات"]) assert.equal(deniesWhatExists(reply), true, reply);
  assert.equal(deniesWhatExists("ما في قاعة بتوسع هالعدد"), false);
});

test("moving a request without the word date is caught, both ways", () => {
  for (const message of ["خلينا نأجلها للخميس", "بدي الموعد يصير يوم الخميس مش السبت", "قدملي الحجز يومين", "ممكن تأخر موعد القاعة لأسبوع كمان؟", "الخميس احسن، عدلها", "make it thursday instead", "push my booking back a week"]) assert.equal(asksNewDate(message), true, message);
  for (const message of ["اخر خميس بشهر ٣", "عدلها ل ١٢٠ شخص", "make it 120 guests", "قدملي عرض", "move the decor off my plan", "العرس يوم الخميس"]) assert.equal(asksNewDate(message), false, message);
  const pending = [{ status: "PENDING" }];
  for (const reply of ["تمام، أجلتها للخميس.", "ولا يهمك، عدلتها للخميس.", "قدمتلك الحجز يومين.", "Done, I made it Thursday.", "No problem, I pushed your booking back a week."]) assert.equal(claimsBooking(reply, pending), true, reply);
  for (const reply of ["عدلتها لـ ١٢٠ شخص.", "I've made it 120 guests.", "ما أجلتها للخميس."]) assert.equal(claimsBooking(reply, pending), false, reply);
});

test("a reply that names services the cards do not show is replaced", () => {
  const { namesUnshown } = require("../services/ai/honest");
  const plan = [{ category: "venues" }, { category: "photography" }, { category: "decor" }];
  assert.equal(namesUnshown("رح تحتاج تقريباً: قاعة، كوشة، دي جي، ضيافة، وحلوى.", plan), true);
  assert.equal(namesUnshown("You will need a hall, a DJ and catering.", plan), true);
  assert.equal(namesUnshown("هاي القاعة والتصوير والديكور. بدك أضيف دي جي؟", plan), false);
  assert.equal(namesUnshown("تمام، شلنا الدي جي.", plan, ["djs-music"]), false);
  assert.equal(namesUnshown("شوف تحت، ورتبتلك قاعة وتصوير.", plan), false);
});
