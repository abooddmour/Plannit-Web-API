// The chat can neither cancel nor change a booking, and never says it did
const test = require("node:test");
const assert = require("node:assert/strict");
const { asksToChange } = require("../services/ai/intent");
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
