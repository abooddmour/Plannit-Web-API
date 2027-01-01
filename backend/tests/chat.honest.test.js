const test = require("node:test");
const assert = require("node:assert/strict");
const { nothingShown, planProblem } = require("../services/ai/honest");

const ask = (reply, updates, details, language = "en", message = "2000 jd") => nothingShown({ reply, message, updates, details, language });

test("a reply that announces a plan with nothing under it is replaced", async () => {
  const said = await ask("Here's a starting set of services to help you get going.", { budget: 1500 }, { budget: 1500 });
  assert.match(said, /What is the occasion\?/);
  assert.doesNotMatch(said, /starting set/);
});

test("a dead end after a new detail asks for the occasion; a question of the model's stands", async () => {
  assert.match(await ask("Got it, budget 2000 JD.", { budget: 2000 }, { budget: 2000 }), /What is the occasion\?/);
  assert.equal(await ask("What is the event?", { budget: 2000 }, { budget: 2000 }), null);
  assert.equal(await ask("Booking is from the card.", {}, {}, "en", "how do I book?"), null);
});

test("a plan above the budget says by how much", () => {
  const group = (category, cost, capacity) => ({ category, listings: [{ cost, capacity }] });
  const groups = [group("venues", 900, 600), group("photography", 300)];
  assert.match(planProblem(groups, { budget: 1000, guests: 500 }, "en"), /1200 JOD, 200 over/);
  assert.equal(planProblem(groups, { budget: 1500, guests: 500 }, "en"), null);
  assert.match(planProblem([group("venues", 400, 400)], { guests: 500 }, "en"), /no hall on the site holds 500; the largest holds 400/);
});

test("a bare number goes on in the language the user was writing", () => {
  const { spokenLanguage } = require("../services/ai/details");
  const said = (...all) => all.map((content) => ({ role: "user", content }));
  assert.equal(spokenLanguage(said("بدي اعمل عرس", "300"), "en"), "ar");
  assert.equal(spokenLanguage(said("a wedding", "300"), "ar"), "en");
  assert.equal(spokenLanguage([], "ar"), "ar");
});

test("an unusable reply is replaced by the next question", async () => {
  const said = await nothingShown({ reply: "That reply did not come through.", message: "300", updates: { guests: 300 }, details: { guests: 300 }, language: "en", failed: true });
  assert.match(said, /What is the occasion\?/);
});

test("a short correction names the occasion; other sentences do not", () => {
  const { readCorrection, asksTotal } = require("../services/ai/intent");
  for (const [message, event] of [["لا خطوبة", "engagement"], ["مش عرس، خطوبة", "engagement"], ["no, a birthday", "birthday"], ["actually a graduation party", "graduation"]]) assert.equal(readCorrection(message), event, message);
  for (const message of ["بدون عرس", "لا ما بدي تصوير", "عرس", "no flowers", "لا بدي قاعة للعرس"]) assert.equal(readCorrection(message), null, message);
  for (const message of ["كم المجموع؟", "قديش بيطلع كله", "what's the total?", "how much is it all"]) assert.equal(asksTotal(message), true, message);
  for (const message of ["كم معزوم", "how much is the hall", "احجزلي"]) assert.equal(asksTotal(message), false, message);
});

test("the total is added up from the plan shown", () => {
  const { totalAnswer } = require("../services/ai/honest");
  const groups = [{ name: "Venue", listings: [{ cost: 300 }] }, { name: "Decor", listings: [{ cost: 100 }] }];
  assert.equal(totalAnswer(groups, { budget: 900 }, "en"), "The plan below adds up to 400 JOD of your 900 JOD budget, so 500 is left.");
});

test("an occasion said as a wish is read, a question about one is not", () => {
  const { readEvent } = require("../services/ai/intent");
  for (const [message, event] of [["i want a wedding", "wedding"], ["بدي اعمل خطوبة", "engagement"], ["عندي عيد ميلاد", "birthday"]]) assert.equal(readEvent(message), event, message);
  for (const message of ["بدي فستان عرس", "do you have wedding halls?", "قاعات للعرس"]) assert.equal(readEvent(message), null, message);
});

test("a question about the city is replaced by the next real one", async () => {
  const said = await nothingShown({ reply: "مبروك! إيش المدينة اللي بتكون فيها المناسبة؟", message: "بدي اعمل خطوبة", updates: { eventType: "engagement" }, details: { eventType: "engagement" }, language: "ar" });
  assert.match(said, /عدد المعازيم/);
  assert.doesNotMatch(said, /المدينة/);
});

test("offering to show what is already shown is spotted; other questions are not", () => {
  const { offersWhatIsShown } = require("../services/ai/honest");
  for (const reply of ["حلو. تحب تشوف خدمات معينة أو نعرض لك أول مجموعة مقترحة؟", "جاهز أطلع لكم القاعات المتاحة؟", "بدك تشوف اقتراح؟", "Would you like to see a first suggestion?", "Want me to show you some halls?"]) assert.equal(offersWhatIsShown(reply), true, reply);
  for (const reply of ["قديش ميزانيتك؟", "بدك تضيف تصوير؟", "What date do you have in mind?", "هاي الخطة تحت."]) assert.equal(offersWhatIsShown(reply), false, reply);
});

test("three plan levels: lowest price, balanced within budget, highest rated", () => {
  const { levels } = require("../services/ai/plan");
  const option = (id, cost, rating) => ({ id, cost, rating, suitable: true });
  const groups = [{ slug: "venues", options: [option("cheap", 300, 3), option("mid", 500, 4), option("top", 900, 5)] }];
  const plans = levels(groups, 600);
  assert.equal(plans.saver.get("venues"), "cheap");
  assert.equal(plans.balanced.get("venues"), "mid");
  assert.equal(plans.best.get("venues"), "top");
});
