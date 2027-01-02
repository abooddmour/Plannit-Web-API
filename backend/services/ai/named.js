// A listing the user asks about by name ("is Jasmine Hall free that day?"). The server
// answers from the database: a model never sees listing text, so it can only guess.
const { fold, cityKey } = require("./details");
const { costOf, tierFor, rank, APPROXIMATE } = require("./recommend");
const { inEnglish } = require("./names");

// Titles as people say them: without a bracketed note such as "(test)"
const spoken = (title) => fold(String(title || "").replace(/\s*[([][^)\]]*[)\]]\s*$/, ""));

// "النخيل" for "قاعة النخيل": only right after a word that shows a hall or a booking is meant
const shortName = (name) => name.replace(/^(?:قاعه|صاله)\s+|\s+(?:hall|venue)$/, "");
const TAIL = /(?:\s+-\s+.*|\s+(?:للاحتفالات|للافراح|للمناسبات|للتصوير|halls?|studio))$/;
const BEFORE_SHORT = "(?:قاعه|صاله|قصدي|احجز(?:لي|لنا)?|book(?: the)?)\\s+";

// The listings whose Arabic or English name is written in the message
function namedIn(message, listings) {
  const text = fold(message);
  const says = (title) => {
    const name = spoken(title);
    if (name.length < 5) return false;
    if (text.includes(name)) return true;
    // "صالة الشرق" for "صالة الشرق للاحتفالات"
    const plain = name.replace(TAIL, "");
    if (plain !== name && plain.length >= 8 && text.includes(plain)) return true;
    // Also without "قاعة/صالة": "احجزلي قصر العلا" for "صالة قصر العلا للاحتفالات"
    return [name, plain].some((full) => {
      const short = shortName(full);
      if (short === full || short.length < 4) return false;
      const escaped = short.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`${BEFORE_SHORT}${escaped}(?![a-z\\u0621-\\u064A])`).test(text);
    });
  };
  return listings.filter((l) => says(l.titleAr) || says(l.titleEn)).slice(0, 2);
}

// A question that only makes sense about the business just talked about: "شو رقمهم؟"
const ASKS_CONTACT = /رقم(?:هم|ها|ه)?(?![\u0621-\u064A])|وين (?:صاله|قاعه|محل)|تلفون|(?:كيف )?(?:اتواصل|احكي) معهم|وين (?:مكانهم|مكانها|موقعهم|موقعها|محلهم|هم|هي)(?![\u0621-\u064A])|عنوان(?:هم|ها)|موقع(?:هم|ها)/;
const ASKS_MORE = /(?:سعر|تقييم|خدمات|اسعار|منيو)(?:هم|ها)(?![\u0621-\u064A])|بتساع|بيساعو|بتوسع|\b(?:can|does|will) it (?:fit|hold|seat)\b|\bcapacity\b|\bhow many (?:people|guests) (?:does|can) it\b/;
const asksContact = (message) => ASKS_CONTACT.test(fold(message));
const followsUp = (message) => asksContact(message) || ASKS_MORE.test(fold(message));

const MONTHS = [
  "january|كانون (?:ال)?ثاني", "february|شباط", "march|اذار", "april|نيسان", "may|ايار", "june|حزيران",
  "july|تموز", "august|اب", "september|ايلول", "october|تشرين (?:ال)?اول", "november|تشرين (?:ال)?ثاني", "december|كانون (?:ال)?اول",
];

// The day and month written in the question, for when the model did not record them
function readDate(message) {
  const text = fold(message).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) % 16));
  const numeric = /(?<!\d)(\d{1,2})\s*(?:\/|بشهر|شهر)\s*(\d{1,2})(?!\d)/.exec(text);
  if (numeric) return { day: Number(numeric[1]), month: Number(numeric[2]) };
  for (const [index, names] of MONTHS.entries()) {
    const month = `(?:${names})(?![a-z\\u0621-\\u064A])`;
    const found =
      new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${month}`).exec(text) ||
      new RegExp(`${month}\\s+(\\d{1,2})(?!\\d)`).exec(text);
    if (found) return { day: Number(found[1]), month: index + 1 };
  }
  return null;
}

// "بتيساع 280؟": the number in a question about room, when the model did not record it
function readGuests(message) {
  const text = fold(message).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) % 16));
  const found = /(?:ساع\S*|يساع\S*|\bholds?|\bfits?|\bcapacity(?: for)?|\b(?:room|space|seats?) for)\s*(?:ل|لـ)?\s*(\d{2,5})(?!\d)|(\d{2,5})\s*(?:شخص|واحد|معزوم|people|persons?|guests|invitees|pax)/.exec(text);
  return found ? Number(found[1] || found[2]) : null;
}

/** One card group: the facts about that listing. It gets a card only if it can still be booked. */
function factsAbout(listing, { guests, date }, taken, language, message = "") {
  const ar = language === "ar";
  const title = ar ? listing.titleAr || listing.titleEn : listing.titleEn || listing.titleAr;
  const small = Boolean(guests && listing.capacity && listing.capacity < guests);
  const booked = taken.has(listing.id);
  const cost = costOf(listing, guests);
  const facts = [];
  if (listing.capacity) {
    const short = small ? (ar ? `، يعني ما بتكفي لـ ${guests}` : `, not enough for ${guests}`) : "";
    facts.push(ar ? `بتساع ${listing.capacity} شخص${short}` : `holds ${listing.capacity} people${short}`);
  }
  if (cost !== null) {
    const about = listing.priceApproximate ? (ar ? "تقريباً " : "about ") : "";
    const tier = tierFor(listing, guests);
    const covers = tier ? (ar ? ` لـ${tier.guests} شخص` : ` for ${tier.guests} guests`) : listing.priceFor ? ` (${ar ? listing.priceFor : inEnglish(listing.priceFor)})` : "";
    const from = !tier && listing.pricingType === "STARTING_FROM" ? (ar ? "يبدأ من " : "from ") : "";
    facts.push(ar ? `السعر ${from}${about}${cost} دينار${covers}` : `costs ${from}${about}${cost} JOD`);
  }
  if (listing.rating != null) facts.push(ar ? `تقييمها على Google Maps ${listing.rating}` : `rated ${listing.rating} on Google Maps`);
  if (date && listing.category.slug === "venues") {
    if (booked) facts.push(ar ? `محجوزة يوم ${date}` : `already booked on ${date}`);
    else facts.push(ar ? `ما عليها حجز مقبول يوم ${date}، والتأكيد من صاحبها` : `no accepted booking on ${date}; the provider confirms`);
  }
  if (!facts.length) facts.push(ar ? "التفاصيل بصفحة الإعلان" : "see its page for details");
  return {
    category: listing.category.slug,
    note: `«${title}»: ${facts.join(ar ? "، " : ", ")}.${serviceLines(listing, message, language)}`,
    listings: small || booked ? [] : [{ ...listing, services: undefined, over: null }],
    blocked: small || booked,
  };
}

const ASKS_SERVICES = /خدم|اسعار|قديش|بكم|بكج|باقه|باقات|عندهم|عندها|عنده|بيقدم|منيو|services|prices|menu|package|offer/;
const MAX_SERVICES = 8;

// The business's own price list, when the question is about it. Rows the question names come first.
function serviceLines(listing, message, language) {
  const text = fold(message);
  const all = listing.services || [];
  const words = text.split(/[^a-z0-9\u0621-\u064A]+/).filter((w) => w.length > 2);
  const own = fold(`${listing.titleAr} ${listing.titleEn}`);
  const hit = all.filter((s) => words.some((w) => !own.includes(w) && !ASKS_SERVICES.test(w) && fold(`${s.name} ${inEnglish(s.name)}`).includes(w.replace(/^ال/, ""))));
  if (!hit.length && !ASKS_SERVICES.test(text)) return "";
  const rows = (hit.length ? hit : all).slice(0, MAX_SERVICES);
  if (!rows.length) return "";
  const ar = language === "ar";
  const line = (s) => {
    const price = s.min === s.max ? `${s.min}` : `${s.min}–${s.max}`;
    const unsure = s.unconfirmed ? (ar ? " (توفرها بده تأكيد)" : " (availability to confirm)") : "";
    const [name, unit] = ar ? [s.name, s.unit] : [inEnglish(s.name), inEnglish(s.unit)];
    return `\n• ${name}: ${price} ${ar ? "دينار" : "JOD"} ${unit}${unsure}`;
  };
  const more = !hit.length && all.length > rows.length ? (ar ? `\nوفي كمان ${all.length - rows.length} بصفحة المحل.` : `\n${all.length - rows.length} more on its page.`) : "";
  return `${rows.map(line).join("")}${more}${listing.priceApproximate ? `\n${APPROXIMATE[ar ? "ar" : "en"]}` : ""}`;
}

const asksCheaper = (message) => /ارخص|اوفر|اقل سعر|هالغلا|غالي (?:علي|علينا|كتير|شوي)|cheaper|cheapest|less expensive|lower price|more affordable/.test(fold(message));

// Cheaper than the one named, in the same city and category, and not rated lower
function cheaperThan(listing, rivals, details, language) {
  const ar = language === "ar";
  const title = (l) => (ar ? l.titleAr || l.titleEn : l.titleEn || l.titleAr);
  const limit = costOf(listing, details.guests);
  const pool = rivals.filter((l) => {
    const cost = costOf(l, details.guests);
    return l.id !== listing.id && cityKey(l.city) === cityKey(listing.city) && limit !== null && cost !== null && cost < limit
      && (!details.guests || !l.capacity || l.capacity >= details.guests);
  });
  const same = pool.filter((l) => listing.rating == null || (l.rating ?? 0) >= listing.rating);
  const found = rank(same.length ? same : pool, { guests: details.guests }).listings;
  const note = !pool.length
    ? ar ? `ما لقيت أرخص من «${title(listing)}» بنفس القسم.` : `Nothing in this category is cheaper than "${title(listing)}".`
    : same.length
      ? ar ? `أرخص من «${title(listing)}» وتقييمها مش أقل:` : `Cheaper than "${title(listing)}" and rated at least as high:`
      : ar ? `في أرخص من «${title(listing)}»، بس تقييمها أقل أو مش معروف:` : `Cheaper than "${title(listing)}", but rated lower or not rated:`;
  const about = (l) => `\n• ${title(l)}: ${costOf({ ...l, services: rivals.find((r) => r.id === l.id)?.services }, details.guests)} ${ar ? "دينار" : "JOD"}${l.rating == null ? "" : ar ? `، تقييمها ${l.rating}` : `, rated ${l.rating}`}`;
  const approximate = found.some((l) => l.priceApproximate) ? `\n${APPROXIMATE[ar ? "ar" : "en"]}` : "";
  return { category: listing.category.slug, note: `${note}${found.map(about).join("")}${approximate}`, listings: found };
}

const INTRO = { ar: "هاي المعلومات من الموقع:", en: "This is what the site itself says." };

// "Book it for me": the answer says it is the user who books
const BOOK_INTRO = { ar: "ما بحجز لحالي. هاي معلوماتها من الموقع، وإذا مناسبة اكبس «احجز» وأكد الطلب بنفسك.", en: "I don't book by myself. This is what the site says; if it suits you, press Book and confirm." };
const introFor = (message, language) => (/احجز|\bbook\b/i.test(message) ? BOOK_INTRO : INTRO)[language];

module.exports = { asksContact, followsUp, namedIn, factsAbout, readDate, readGuests, introFor, asksCheaper, cheaperThan };
