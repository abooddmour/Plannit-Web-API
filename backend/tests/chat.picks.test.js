// Tapped choices: recorded by the server itself, and several services show at once.
process.env.GROQ_API_KEY = "test-groq";
process.env.GEMINI_API_KEY = "";
process.env.CLOUDFLARE_ACCOUNT_ID = "";
process.env.CLOUDFLARE_API_TOKEN = "";
require("dotenv").config({ quiet: true });

const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const app = require("../app");
const { prisma } = require("../lib/prisma");

const PREFIX = `picks-test-${Date.now()}-${process.pid}`;
const realFetch = globalThis.fetch;
let modelSays;
let server;
let base;
let counter = 0;

const post = async (path, body, token) => {
  const res = await realFetch(`${base}/api${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
};
const newUser = async () =>
  (await post("/auth/register", { name: "Picks Tester", email: `${PREFIX}-${++counter}@example.test`, password: "Picks12345" })).json.data.token;
const chat = (token, message, picks) => post("/chat", { message, language: "ar", picks }, token);
const categories = (res) => res.json.data.suggestions.map((group) => group.category);

before(async () => {
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  globalThis.fetch = async (url, options) =>
    String(url).startsWith(base)
      ? realFetch(url, options)
      : new Response(JSON.stringify({ choices: [{ message: { content: modelSays } }] }), { status: 200 });
});
beforeEach(() => {
  modelSays = JSON.stringify({ reply: "تمام", details: {} });
});
after(async () => {
  globalThis.fetch = realFetch;
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
  await new Promise((done) => server.close(done));
  await prisma.$disconnect();
});

test("tapped choices are recorded even when the model reads them wrongly, and every service shows", async () => {
  modelSays = JSON.stringify({ reply: "تمام", details: { budget: 9, city: "عمان" } });
  const picks = { eventType: "engagement", city: "irbid", guests: 100, budget: 2000, services: ["venues", "photography", "flowers", "decor"] };
  const res = await chat(await newUser(), "بدي أرتب لخطوبة", picks);
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.data.details, picks);
  assert.deepEqual(categories(res), picks.services);
});

test("a tapped service list replaces the saved one", async () => {
  const token = await newUser();
  await chat(token, "بدي قاعة وتصوير", { services: ["venues", "photography"] });
  const res = await chat(token, "بدي: ورد", { services: ["flowers"] });
  assert.deepEqual(res.json.data.details.services, ["flowers"]);
  assert.deepEqual(categories(res), ["flowers"]);
});

test("an event with a budget and no service gets a starting set at once", async () => {
  modelSays = JSON.stringify({ reply: "مبروك", details: { eventType: "engagement", budget: 2000 } });
  const res = await chat(await newUser(), "خطوبتي قربت ومعي الفين");
  assert.deepEqual(categories(res), ["venues", "photography", "decor"]);
  assert.deepEqual(res.json.data.details.services, ["venues", "photography", "decor"]);
});

test("without a budget, or after dropping a service, nothing is added for the customer", async () => {
  modelSays = JSON.stringify({ reply: "مبروك", details: { eventType: "engagement" } });
  assert.deepEqual(categories(await chat(await newUser(), "خطوبتي قربت")), []);
  modelSays = JSON.stringify({ reply: "تمام", details: { eventType: "engagement", budget: 500, removeServices: ["photography"] } });
  assert.deepEqual(categories(await chat(await newUser(), "خطوبة ب 500 بدون تصوير")), []);
});

test("unknown or out-of-range choices are refused", async () => {
  const token = await newUser();
  for (const picks of [{ services: ["farms"] }, { budget: -1 }, { guests: 1.5 }, { role: "admin" }]) {
    assert.equal((await chat(token, "مرحبا", picks)).status, 400, JSON.stringify(picks));
  }
});

test("an occasion said plainly is kept even when the model records nothing", async () => {
  const res = await chat(await newUser(), "خطوبتي قربت ومحتارة");
  assert.equal(res.json.data.details.eventType, "engagement");
});

test("the recommendations fit the budget together, and a wedding gets a wedding photographer", () => {
  const { priceFor, choose } = require("../services/ai/plan");
  const event = { eventType: "wedding", guests: 100 };
  const studio = (id, listed, services, rating) => ({ id, rating, priceFor: listed, pricingType: "STARTING_FROM", priceAmount: services[0].min, category: { slug: "photography" }, services });
  const events = priceFor(studio("a", "تغطية حفلات", [{ name: "تغطية حفلات", min: 60 }], 5), event);
  const weddings = priceFor(studio("b", "تصوير أعراس", [{ name: "تصوير أعراس", min: 190 }], 4), event);
  assert.equal(events.suitable, false);
  assert.equal(weddings.suitable, true);
  const option = (id, cost, rating) => ({ id, cost, rating, suitable: true });
  const picks = choose(
    [
      { slug: "photography", options: [{ id: "a", rating: 5, ...events }, { id: "b", rating: 4, ...weddings }] },
      { slug: "venues", options: [option("cheap", 300, 3), option("better", 450, 4.5), option("dear", 900, 5)] },
    ],
    700
  );
  assert.equal(picks.get("photography").id, "b");
  assert.equal(picks.get("venues").id, "better");
});
