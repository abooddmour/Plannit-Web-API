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
