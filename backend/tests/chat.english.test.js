// English as customers write it, read by the server without a model.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readRequest, readEvent, asksStatus, readCorrection, asksTotal, asksOthers } = require("../services/ai/intent");
const { asksCheaper, readGuests } = require("../services/ai/named");
const { claimsBooking } = require("../services/ai/bookingGuard");
const { tidyReply } = require("../services/ai/tidy");

test("services under their everyday English names", () => {
  const cases = {
    "somewhere to hold the party": "venues", "someone to film it": "videography", "mansaf for lunch": "catering",
    "desserts": "cakes-sweets", "a bouquet": "flowers", "a zaffa": "djs-music", "a kosha": "decor", "a gown": "dresses",
    "a tuxedo": "menswear", "hair and make-up": "beauty-makeup", "a limo": "transportation", "an organiser": "planners",
  };
  for (const [words, slug] of Object.entries(cases)) assert.deepEqual(readRequest(words).services, [slug], words);
});

test("a service that is dropped or already arranged is not shown again", () => {
  for (const words of [
    "skip the flowers", "drop the DJ", "forget about the car", "no need for catering", "not the dj",
    "we already have a hall", "photography is covered", "take out the flowers", "the cake is not needed",
  ]) assert.deepEqual(readRequest(words).services, [], words);
  assert.deepEqual(readRequest("is the hall booked that day?").services, ["venues"]);
});

test("occasions, corrections, totals, cheaper asks and request status", () => {
  assert.equal(readEvent("we're getting engaged"), "engagement");
  assert.equal(readEvent("i'm getting married in june"), "wedding");
  assert.equal(readEvent("I'm throwing a birthday party for my daughter"), "birthday");
  assert.equal(readEvent("do you have halls for a wedding?"), null);
  assert.equal(readCorrection("sorry I meant graduation"), "graduation");
  assert.equal(readCorrection("make it an engagement instead"), "engagement");
  assert.equal(asksTotal("how much will it all cost?"), true);
  assert.equal(asksCheaper("something less expensive"), true);
  assert.equal(asksStatus("did they accept my request?"), true);
  assert.equal(asksStatus("has the hall replied?"), true);
  assert.equal(asksStatus("cancel my booking"), false);
  assert.deepEqual(readRequest("did the hall reply to my booking?"), { services: [], show: false });
  assert.equal(readGuests("do you have room for 150?"), 150);
});

test("English booking claims are caught, and honest sentences pass", () => {
  for (const said of ["I will reserve it", "I'll make the booking for you", "Consider it booked", "You're all set, it's reserved", "Let me book that for you", "Booked!"]) {
    assert.equal(claimsBooking(said), true, said);
  }
  for (const said of ["I can't book for you", "Once they accept, your booking is confirmed", "Press Book to send the request"]) {
    assert.equal(claimsBooking(said), false, said);
  }
});

test("an English reply keeps no Arabic gloss", () => {
  assert.equal(tidyReply("A henna night (حنّا) is lovely."), "A henna night is lovely.");
});

test("only these services, other choices, and a short correction", () => {
  assert.equal(readRequest("no need for the decoration, just hall and cake").only, true);
  assert.deepEqual(readRequest("no need for the decoration, just hall and cake").services, ["venues", "cakes-sweets"]);
  assert.equal(readRequest("بدون كوشة، بكفيني قاعة وكيك").only, true);
  assert.equal(readRequest("just wondering, do you have halls?").only, undefined);
  assert.equal(readRequest("I only need flowers too").only, undefined);
  assert.equal(asksOthers("show me other ones"), true);
  assert.equal(asksOthers("طيب فرجيني غيرهم"), true);
  assert.equal(readCorrection("sorry i meant graduation not birthday"), "graduation");
  assert.deepEqual(readRequest("a photo studio").services, ["studios"]);
});
