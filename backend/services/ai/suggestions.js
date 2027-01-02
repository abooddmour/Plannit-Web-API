// The listing cards under an answer. Everything here comes from the database: no listing
// text goes to a model, and no price or availability comes from one.
const { prisma } = require("../../lib/prisma");
const { searchPublicListings, listActiveCategories } = require("../marketplace.service");
const { cityKey, resolveDate } = require("./details");
const { rank, wantedServices, noteFor, costOf, totalNote, extrasFor } = require("./recommend");
const { priceFor, choose, levels, oneCake } = require("./plan");
const { english } = require("./english");
const { priceAnswer } = require("./prices");
const { namedIn, factsAbout, readDate, readGuests, asksCheaper, cheaperThan, asksContact, followsUp } = require("./named");

// Halls that already have an accepted booking on that day
async function takenHalls(date) {
  if (!date) return new Set();
  const rows = await prisma.bookingRequest.findMany({
    where: { status: "ACCEPTED", eventDate: new Date(date), listingId: { not: null } },
    select: { listingId: true },
  });
  return new Set(rows.map((row) => row.listingId));
}

const MAX_PRICES = 12;
const MAX_OPTIONS = 5;
// A note from collecting the data, not something for the customer
const clean = (text) => text?.replace(/\s*\(نفس التقدير[^)]*\)/, "") || null;

// The business's own price list, sent with its card so every price it has can be opened
const priceList = (services) =>
  (Array.isArray(services) ? services : []).slice(0, MAX_PRICES).map((s) => ({
    name: clean(s.name),
    nameEn: s.nameEn || english(s.name),
    min: Number(s.min) || null,
    max: Number(s.max) || null,
    unit: s.unit || null,
    unitEn: s.unitEn || english(s.unit),
    unconfirmed: Boolean(s.unconfirmed),
  }));

// One card of the plan. `what` says what the price pays for, in both languages when known
function card({ services, cost, what, tier, suitable, over, otherEvent, ...listing }, budget, guests) {
  const row = (services || []).find((s) => s.name === what);
  return {
    ...listing,
    cost,
    what: clean(what),
    whatEn: row?.nameEn || english(what) || (what === listing.priceFor && listing.priceForEn) || null,
    tier: tier || null,
    suitable,
    otherEvent: Boolean(otherEvent),
    over: budget && cost > budget ? cost - budget : null,
    prices: priceList(services),
    oneCake: oneCake({ what, tier, pricingType: listing.pricingType, services }, guests),
  };
}

const ALL_TAKEN = { ar: "كل القاعات المطابقة محجوزة بهداك اليوم. جرّب تاريخ تاني.", en: "Every matching hall is booked that day. Try another date." };

// The price lists, read only where they are used; they never go out with a card
async function withServices(listings) {
  const rows = await prisma.listing.findMany({ where: { id: { in: listings.map((l) => l.id) } }, select: { id: true, services: true } });
  const byId = new Map(rows.map((r) => [r.id, r.services]));
  return listings.map((l) => ({ ...l, services: byId.get(l.id) }));
}

// Where a business is and how to reach it, as its own page shows it
async function contactLines(id, language) {
  const row = await prisma.listing.findUnique({ where: { id }, select: { contactPhone: true, locationAr: true, area: true } });
  const ar = language === "ar";
  const place = row?.locationAr || row?.area;
  return [row?.contactPhone && `\n${ar ? "رقمهم" : "Phone"}: ${row.contactPhone}`, place && `\n${ar ? "العنوان" : "Address"}: ${place}`]
    .filter(Boolean)
    .join("") || `\n${ar ? "ما في رقم ولا عنوان مسجل إلهم." : "No phone or address is listed."}`;
}

// Facts about the listings the message names. When one cannot be booked for this event,
// the usual choices for its category follow it.
async function namedGroups(message, updates, details, language, earlier = []) {
  const { listings } = await searchPublicListings({ page: 1, limit: 200 });
  let named = namedIn(message, listings);
  // "شو رقمهم؟" is about the business named in the last few messages
  if (!named.length && followsUp(message)) {
    named = [...earlier].reverse().slice(0, 3).map((text) => namedIn(text, listings)).find((found) => found.length) || [];
  }
  if (!named.length) return null;
  // The day asked about, even when the model did not record it
  const asked = { ...details, date: resolveDate(readDate(message)) || details.date, guests: readGuests(message) || details.guests };
  const taken = await takenHalls(asked.date);
  const priced = await withServices(named);
  const groups = priced.map((listing) => factsAbout(listing, asked, taken, language, message));
  if (asksContact(message)) for (const [i, listing] of priced.entries()) groups[i].note += await contactLines(listing.id, language);
  if (asksCheaper(message)) {
    const rivals = await withServices(listings.filter((l) => l.category.slug === named[0].category.slug && !taken.has(l.id)));
    return [...groups.map(({ blocked: _, ...group }) => group), cheaperThan(priced[0], rivals, asked, language)];
  }
  const blocked = groups.find((group) => group.blocked);
  const others = blocked ? await suggestionsFor({ addServices: [blocked.category] }, {}, { ...asked, services: [blocked.category] }, language) : [];
  return [...groups.map(({ blocked: _, ...group }) => group), ...others];
}

// Everything a recommendation may come from: the same city and size rules as the cards
function poolFor(listings, ranked, details) {
  const inCity = listings.filter((l) => !details.city || cityKey(l.city) === details.city);
  return (inCity.length ? inCity : listings)
    .filter((l) => ranked.status === "too_small" || !details.guests || !l.capacity || l.capacity >= details.guests)
    .map((l) => ({ ...l, ...priceFor(l, details) }));
}

// Real listings for what this message was looking for, one group for each service
async function suggestionsFor(updates, request, details, language) {
  let services = wantedServices(updates, details, request.all);
  if (!services.length && request.show) services = details.services || [];
  if (!services.length) return [];
  const [{ categories }, taken] = await Promise.all([listActiveCategories(), takenHalls(details.date)]);
  const searched = new Map();
  const search = (slug) => {
    if (!searched.has(slug)) searched.set(slug, load(slug));
    return searched.get(slug);
  };
  const load = async (slug) => {
    const found = await searchPublicListings({ category: slug, page: 1, limit: 200 });
    // The price lists: halls are priced by guest count, others by occasion
    const listings = await withServices(found.listings);
    let free = slug === "venues" ? listings.filter((l) => !taken.has(l.id)) : listings;
    // "Others": ones not shown yet, unless everything has been
    const fresh = request.seen ? free.filter((l) => !request.seen.has(l.id)) : [];
    if (fresh.length) free = fresh;
    // Booked out where the user wants it: say that, rather than offering another city
    const inCity = (list) => list.filter((l) => !details.city || cityKey(l.city) === details.city);
    const allTaken = inCity(listings).length > 0 && !inCity(free).length;
    return { listings: allTaken ? [] : free, allTaken };
  };
  const found = await Promise.all(
    services.map(async (slug) => {
      const category = categories.find((c) => c.slug === slug) || { slug, nameAr: slug, nameEn: slug };
      const { listings, allTaken } = await search(slug);
      const ranked = rank(listings, details);
      const pool = poolFor(listings, ranked, details);
      return { slug, category, listings, allTaken, ranked, pool };
    })
  );
  const options = found.map((g) => ({ slug: g.slug, options: g.pool }));
  const plans = levels(options, details.budget);
  const level = request.cheapest ? "saver" : "balanced";
  const picks = choose(options, request.cheapest ? 0 : details.budget); // no upgrades when cheaper is asked for
  const groups = found.map(({ slug, category, listings, allTaken, ranked, pool }) => {
    const note = allTaken ? ALL_TAKEN[language] : noteFor(ranked, details, category, language) + extrasFor(ranked.listings, language, details, new Map(listings.map((l) => [l.id, costOf(l, details.guests)])));
    const pick = picks.get(slug);
    const byId = new Map(pool.map((o) => [o.id, o]));
    // The recommended one first, then the other plan levels' picks, then the ranked others
    const own = Object.fromEntries(Object.entries(plans).map(([name, map]) => [name, map.get(slug) || null]));
    const order = [pick?.id, ...Object.values(own), ...ranked.listings.map((l) => l.id)].filter(Boolean);
    const shown = [...new Set(order)]
      .slice(0, MAX_OPTIONS)
      .map((id) => byId.get(id) || { ...ranked.listings.find((l) => l.id === id), ...priceFor(listings.find((l) => l.id === id), details), services: listings.find((l) => l.id === id)?.services });
    const problem = allTaken || ["none", "other_city", "too_small"].includes(ranked.status);
    return {
      category: slug,
      name: language === "ar" ? category.nameAr : category.nameEn,
      note,
      warning: problem ? (allTaken ? ALL_TAKEN[language] : noteFor(ranked, details, category, language)) : null,
      reason: pick?.reason || null,
      budget: details.budget || null,
      guests: details.guests || null,
      level,
      levels: own,
      listings: shown.map((l) => card(l, details.budget, details.guests)),
    };
  });
  // The total counts every service of the event, not only the ones shown now, and only
  // listings that fit: cheapest first, so the first card is the cheapest one that does
  const priced = await Promise.all(
    (details.services || []).map(async (slug) => {
      const { listings } = await search(slug);
      const found = rank(listings, details);
      const fits = ["within", "nearest", "found"].includes(found.status);
      const category = categories.find((c) => c.slug === slug);
      const name = category ? (language === "ar" ? category.nameAr : category.nameEn) : slug;
      // Priced for this event, like the plan under the reply: the cheapest that can be picked
      const options = poolFor(listings, found, details);
      const pick = fits ? choose([{ slug, options }], 0).get(slug) : null;
      return { name, cost: options.find((o) => o.id === pick?.id)?.cost ?? null };
    })
  );
  const total = totalNote(
    priced.filter((p) => p.cost !== null).map((p) => p.cost),
    details.budget,
    language,
    priced.filter((p) => p.cost === null).map((p) => p.name)
  );
  if (total) groups.at(-1).note += `\n${total}`;
  return groups;
}

/**
 * The card groups under an answer. The answer still goes out if the listings cannot be read.
 * Card lines speak `language`. `named` means they answer a question about a listing by name.
 */
async function listingsFor(updates, request, details, message, language, earlier) {
  try {
    const named = await namedGroups(message, updates, details, language, earlier);
    if (named) return { named: true, groups: named };
    const asked = await priceAnswer(message, details, language, {
      load: async () => withServices((await searchPublicListings({ page: 1, limit: 200 })).listings),
      costOf,
    });
    if (asked) return { named: true, groups: asked };
    return { named: false, groups: await suggestionsFor(updates, request, details, language) };
  } catch (error) {
    console.error("[ai] listings lookup failed:", error.message);
    return { named: false, groups: [] };
  }
}

module.exports = { listingsFor };
