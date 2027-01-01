// A price question that names no business: "قديش مكياج سهرة؟", "how much is a three tier cake?".
// Answered from the businesses' own price lists and from general Irbid estimates
// (data/market.json). No model sees either, so no price can be made up.
const { fold } = require("./details");
const { readRequest } = require("./intent");
const { APPROXIMATE } = require("./recommend");
const { inEnglish } = require("./names");
const market = require("../../data/market.json");


const ASKS_PRICE = /قديش|(?<![\u0621-\u064A])(?:بكم|كم (?:سعر|حق|بكلف|بتكلف|تكلفه))|(?<![\u0621-\u064A])(?:ال)?(?:سعر|اسعار|اسعاركم|تكلفه)|بكلف|بتكلف|\b(?:how much|prices?|costs?|price range)\b/;
// The plan's own total and "anything cheaper?" are answered from the plan
const ABOUT_THE_PLAN = /مجموع|توتال|الخطه|ميزاني|معقول|ارخص|بيطلع|بطلع|\b(?:total|plan|budget|cheaper)\b/;

const STOP = new Set(
  ("قديش بكم سعر اسعار السعر الاسعار تكلفه بكلف بتكلف حق بدي بدنا شو في فيه عند عندكم عندهم تقريبا تقريبي يعني هلا طيب لو سمحت ممكن " +
    "اعرف احكيلي قلي مع على عن من الى او هو هي كم يا لي لنا اربد باربد باربد شخص اشخاص معزوم دينار ليره " +
    "how much is are the a an of for in irbid price prices cost costs what does do i we my our with and or to get it one some me tell please " +
    "people guests jod").split(/\s+/).map(fold)
);

// Words people use, turned into the words the price lists use
const SAME = {
  قاعات: "قاعه", صالات: "قاعه", صاله: "قاعه", hall: "قاعه", halls: "قاعه", صدر: "سدر", صدور: "سدر", سدور: "سدر", مناسف: "منسف", المناسف: "منسف", جاتو: "كيك", كيكه: "كيك", تورته: "كيك",
  ميكب: "مكياج", ميك: "مكياج", باكج: "بكج", باكيج: "بكج", تاجير: "ايجار", اجار: "ايجار", استئجار: "ايجار",
  مسكه: "مسكه", بطاقه: "بطاقه", بطاقات: "بطاقه", كروت: "بطاقه", كرت: "بطاقه", دعوات: "دعوه", البدله: "بدله", بدلات: "بدله",
  فساتين: "فستان", سيارات: "سياره", ورود: "ورد", زهور: "ورد", طوابق: "طوابق", طابق: "طابق", تساريح: "تسريحه",
  makeup: "مكياج", hair: "شعر", haircut: "قص", cake: "كيك", cakes: "كيك", mansaf: "منسف", tray: "سدر", lamb: "لحم", chicken: "دجاج",
  dress: "فستان", gown: "فستان", rent: "ايجار", rental: "ايجار", buy: "شراء", suit: "بدله", groom: "عريس", bride: "عروس", bridal: "عروس",
  bouquet: "بوكيه", flowers: "ورد", wedding: "زفاف", engagement: "خطوبه", graduation: "تخرج", henna: "حناء", video: "فيديو", drone: "درون", reel: "ريلز", reels: "ريلز",
  car: "سياره", driver: "سائق", bus: "باص", van: "فان", invitation: "دعوه", invitations: "دعوه", cards: "بطاقه", album: "البوم", session: "جلسه",
  zaffa: "زفه", zaffe: "زفه", dj: "دي", kunafa: "كنافه", knafeh: "كنافه", baklava: "بقلاوه", coffee: "قهوه", juice: "عصير", water: "مياه",
  photo: "صور", photos: "صور", passport: "جواز", kosha: "كوشه", stage: "كوشه", nails: "اظافر", manicure: "منكير",
};

// "بالمكياج" -> "مكياج"
const bare = (word) => (word.length > 3 ? word.replace(/^(?:وال|بال|لل|عال|هال|ال)/, "") : word);
const canonical = (word) => SAME[word] || SAME[bare(word)] || bare(word);
const words = (text) => fold(text).split(/[^a-z0-9\u0621-\u064A]+/).filter(Boolean);

// The item asked about: what is left after the price words
const itemWords = (message) => [...new Set(words(message).filter((w) => !STOP.has(w) && !STOP.has(bare(w)) && !/^\d+$/.test(w)).map(canonical))].filter((w) => w.length > 1);

// Words that say whose or which occasion, not what is sold: they only break ties
const WEAK = new Set("عرس فرح زفاف عروس عريس خطوبه".split(" ").map(fold));
// Add-ons are not the price of the thing itself
const EXTRA = /اضافي|توصيل/;

// How many of the words asked about the name has: what is sold, then whose or which occasion
const matches = (name, item) => {
  const inName = words(name).map(canonical);
  const has = (w) => inName.some((n) => n === w || (w.length > 3 && n.startsWith(w)));
  const strong = item.filter((w) => !WEAK.has(w)).filter(has).length;
  const weak = item.filter((w) => WEAK.has(w)).filter(has).length;
  // Something specific was asked: an occasion word alone is not a match
  if (item.some((w) => !WEAK.has(w)) && !strong) return { strong: 0, weak: 0 };
  return { strong, weak };
};

const most = (rows, of) => Math.max(0, ...rows.map(of));

// The rows that match the most words. The occasion narrows them only when enough rows name it.
// "without a driver" is not an answer to "with a driver"
const leftOut = (name, item) => !item.includes("بدون") && [...fold(name).matchAll(/بدون (\S+)/g)].some((m) => item.includes(canonical(m[1])));

function best(rows, item) {
  const asksExtra = item.some((w) => EXTRA.test(w));
  const scored = rows
    .filter((row) => (asksExtra || !EXTRA.test(fold(row.name))) && !leftOut(row.name, item))
    .map((row) => ({ row, ...matches(`${row.name} ${inEnglish(row.name)} ${row.section || ""}`, item) }))
    .filter((s) => s.strong || s.weak);
  const top = most(scored, (s) => s.strong);
  let kept = scored.filter((s) => s.strong === top);
  const weak = most(kept, (s) => s.weak);
  const named = kept.filter((s) => s.weak === weak);
  if (named.length >= 3) kept = named;
  return { top: kept.length ? top * 10 + 1 : 0, rows: kept.map((s) => s.row) };
}

const MAX_LINES = 4;
const amount = (min, max) => (Number(min) === Number(max) ? `${Number(min)}` : `${Number(min)}–${Number(max)}`);
const UNITS = { للشخص: "per person", للقطعة: "each", للخدمة: "per service", للصنف: "per item", للكيلو: "per kilo", لليوم: "per day", للساعة: "per hour", للمناسبة: "per event", للحفلة: "per party", للفستان: "per dress", للقالب: "per cake", للبوكيه: "per bouquet" };
const speak = (text, ar) => {
  if (ar || !text) return text;
  const known = inEnglish(text);
  return known !== text ? known : UNITS[text] || text;
};

// Up to `size` rows spread from the lowest price to the highest, so every level shows
function spread(rows, size = MAX_LINES) {
  const sorted = [...rows].sort((a, b) => Number(a.min) - Number(b.min) || Number(a.max) - Number(b.max));
  if (sorted.length <= size) return sorted;
  return Array.from({ length: size }, (_, i) => sorted[Math.round((i * (sorted.length - 1)) / (size - 1))]);
}

const currency = (ar) => (ar ? "دينار" : "JOD");
const title = (l, ar) => (ar ? l.titleAr || l.titleEn : l.titleEn || l.titleAr);
const cardFor = (l, what, cost) => ({ ...l, services: undefined, what, cost, suitable: true, over: null });

function marketLines(rows, ar) {
  if (!rows.length) return "";
  const head = ar ? "تقدير عام بإربد (مش لمحل معين):" : "General estimate in Irbid (not one business):";
  const line = (r) => `\n• ${speak(r.name, ar)}: ${amount(r.min, r.max)} ${currency(ar)}${r.unit ? ` ${speak(r.unit, ar)}` : ""}`;
  return `${head}${spread(rows).map(line).join("")}`;
}

// Each business's cheapest matching line, lowest first, spread over the price range
function vendorLines(offers, ar, guests) {
  if (!offers.length) return { text: "", cards: [] };
  const shown = spread(offers.map((o) => ({ ...o, min: o.row.min, max: o.row.max })));
  const line = ({ listing, row }) => {
    const forAll = guests && row.unit === "للشخص" ? (ar ? ` (لـ${guests}: ${amount(row.min * guests, row.max * guests)})` : ` (${guests} people: ${amount(row.min * guests, row.max * guests)})`) : "";
    const unsure = row.unconfirmed ? (ar ? " (توفرها بده تأكيد)" : " (availability to confirm)") : "";
    return `\n• ${title(listing, ar)}، ${speak(row.name, ar)}: ${amount(row.min, row.max)} ${currency(ar)} ${speak(row.unit || "", ar)}${forAll}${unsure}`;
  };
  const head = ar ? "عند المحلات:" : "At the businesses:";
  const text = `${head}${shown.map(line).join("")}`;
  return { text: ar ? text : text.replaceAll("،", ","), cards: shown.slice(0, 3).map((o) => cardFor(o.listing, speak(o.row.name, ar), Number(o.row.min))) };
}

const LEVELS = { ar: ["اقتصادي", "متوسط", "فاخر"], en: ["Economy", "Mid range", "Premium"] };

// "قديش القاعات؟": three levels from the businesses' own listed prices
function categoryLevels(listings, ar, costOf, guests) {
  const priced = listings
    .map((l) => ({ l, cost: costOf(l, guests) ?? (l.priceAmount == null ? null : Number(l.priceAmount)), each: l.pricingType === "PER_PERSON" && !guests }))
    .filter((x) => x.cost !== null)
    .sort((a, b) => a.cost - b.cost);
  if (!priced.length) return { text: "", cards: [] };
  const third = Math.ceil(priced.length / 3);
  const same = priced[0].cost === priced.at(-1).cost;
  const bands = same ? [priced] : [priced.slice(0, third), priced.slice(third, third * 2), priced.slice(third * 2)].filter((b) => b.length);
  const all = LEVELS[ar ? "ar" : "en"];
  const names = same ? [ar ? "السعر" : "Price"] : bands.length === 2 ? [all[0], all[2]] : all;
  const picked = [];
  const lines = bands.map((band, i) => {
    // The best rated of the band stands for it
    const pick = band.reduce((top, x) => ((x.l.rating ?? 0) > (top.l.rating ?? 0) ? x : top), band[0]);
    picked.push(pick);
    const per = pick.each ? (ar ? " للشخص" : " per person") : guests && pick.l.pricingType === "PER_PERSON" ? (ar ? ` لـ${guests}` : ` for ${guests}`) : "";
    return `\n• ${names[i]}: ${amount(band[0].cost, band.at(-1).cost)} ${currency(ar)}${per} (${ar ? "مثلاً" : "e.g."} ${title(pick.l, ar)} ${pick.cost})`;
  });
  const head = ar ? `أسعار المحلات على الموقع (${priced.length}):` : `Prices at the ${priced.length} businesses on the site:`;
  return { text: `${head}${lines.join("")}`, cards: picked.map((x) => cardFor(x.l, ar ? x.l.priceFor || null : null, x.cost)) };
}

/**
 * -> card groups that answer the question, or null when it is not a price question this can answer.
 * `load` gives the public listings with their price lists.
 */
const ASKS_BARBER = /(?<![\u0621-\u064A])(?:ال|لل|و)?حلاق(?![\u0621-\u064A]|ه شعر)|\bbarbers?\b/;
const NO_BARBER = {
  ar: "ما في محلات حلاقة رجالي على الموقع لسا، الصالونات الموجودة نسائية.",
  en: "There are no men's barbers on the site yet; the salons listed are for women.",
};

async function priceAnswer(message, details, language, { load, costOf }) {
  const text = fold(message);
  if (ASKS_BARBER.test(text) && readRequest(message).services.every((s) => s === "beauty-makeup")) {
    return [{ category: "beauty-makeup", note: NO_BARBER[language === "ar" ? "ar" : "en"], warning: null, reason: null, budget: details.budget || null, guests: details.guests || null, listings: [] }];
  }
  if (!ASKS_PRICE.test(text) || ABOUT_THE_PLAN.test(text)) return null;
  const ar = language === "ar";
  const named = readRequest(message).services;
  const item = itemWords(message);
  const listings = await load();
  const inNamed = (category) => !named.length || named.includes(category);

  const offered = listings.flatMap((listing) =>
    inNamed(listing.category.slug) ? (listing.services || []).map((row) => ({ listing, row, name: row.name })) : []
  );
  const general = market.rows.filter((row) => inNamed(row.category));
  const theirs = best(offered, item);
  const ours = best(general, item);
  const top = Math.max(theirs.top, ours.top);
  // The service's own name says which section, not which item: "قديش القاعات" asks for levels
  const onlyService = item.every((w) => WEAK.has(w) || readRequest(w).services.length);

  // One line for each business, its cheapest match
  const perBusiness = new Map();
  for (const offer of theirs.top === top && !onlyService ? theirs.rows : []) {
    const known = perBusiness.get(offer.listing.id);
    if (!known || Number(offer.row.min) < Number(known.row.min)) perBusiness.set(offer.listing.id, offer);
  }

  let category = named[0] || [...perBusiness.values()][0]?.listing.category.slug || ours.rows[0]?.category;
  if (!category) return null;
  const parts = [];
  let cards = [];
  if (!onlyService && top) {
    const vendors = vendorLines([...perBusiness.values()], ar, details.guests);
    const estimates = marketLines(ours.top === top ? ours.rows : [], ar);
    parts.push(vendors.text, estimates);
    cards = vendors.cards;
  } else {
    if (!named.length) return null;
    const levels = categoryLevels(listings.filter((l) => l.category.slug === category), ar, costOf, details.guests);
    parts.push(levels.text, ["decor", "flowers"].includes(category) ? "" : marketLines(ours.top ? ours.rows : [], ar));
    cards = levels.cards;
    if (["decor", "flowers"].includes(category)) {
      const line = market.decorFlowerLevels.levels.map((l) => `${speak(l.level, ar)} ${l[category]}`).join(ar ? "، " : ", ");
      parts.push(ar ? `ميزانية تقديرية لعرس ${market.decorFlowerLevels.guests} شخص (دينار): ${line}.` : `Estimated budget for a ${market.decorFlowerLevels.guests} guest wedding (JOD): ${line}.`);
    }
  }
  const body = parts.filter(Boolean).join("\n");
  if (!body) return null;
  // No `name`: the chat then shows the note in full above the cards, not a plan
  return [
    {
      category,
      note: `${body}\n${APPROXIMATE[ar ? "ar" : "en"]}`,
      warning: null,
      reason: null,
      budget: details.budget || null,
      guests: details.guests || null,
      listings: cards,
    },
  ];
}

module.exports = { priceAnswer, itemWords };
