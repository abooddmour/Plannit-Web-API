// Real listings for what the user is looking for. The server searches and does the
// arithmetic; listing text never reaches a model, so a listing cannot steer the chat.
const { cityKey, CITY_AR } = require("./details");

const SHOWN = 3;
const SEARCH_FIELDS = ["addServices", "city", "budget", "guests", "date"];

/** The services to look up after this message: the ones it named, or all if it changed the search. */
// `all`: the customer chose several services at once (or got the starting set): show each of them
function wantedServices(updates, details, all = false) {
  const known = details.services || [];
  if (all) return known;
  const named = (updates.addServices || []).filter((s) => known.includes(s));
  if (named.length) return named.slice(0, 2);
  // A change to the budget or the guests touches the whole plan
  return SEARCH_FIELDS.some((field) => updates[field] != null) ? known : [];
}

// A hall priced by guest count: the price of the smallest size that holds them
function tierFor(listing, guests) {
  if (!guests || !listing.services) return null;
  const sizes = listing.services
    .map((s) => ({ name: s.name, guests: Number(/(\d+)\s*شخص/.exec(s.name)?.[1]), cost: Number(s.min) }))
    .filter((s) => s.guests && s.cost)
    .sort((a, b) => a.guests - b.guests);
  return sizes.find((s) => s.guests >= guests) || null;
}

// What the service would cost, or null when the listing does not say
function costOf(listing, guests) {
  const tier = tierFor(listing, guests);
  if (tier) return tier.cost;
  if (listing.pricingType === "CUSTOM_QUOTE" || listing.pricingType === "PER_HOUR") return null;
  const amount = listing.priceAmount ?? listing.priceMin;
  if (amount == null) return null;
  if (listing.pricingType !== "PER_PERSON") return Number(amount);
  return guests ? Number(amount) * guests : null;
}

/** @returns {{status: string, listings: object[]}} up to three, each with `over` (JOD above budget) */
function rank(listings, { city, guests, budget }) {
  if (!listings.length) return { status: "none", listings: [] };
  const inCity = city ? listings.filter((l) => cityKey(l.city) === city) : listings;
  let pool = inCity.length ? inCity : listings;
  let status = inCity.length ? "found" : "other_city";

  const fits = pool.filter((l) => !guests || !l.capacity || l.capacity >= guests);
  if (!fits.length) {
    const largest = [...pool].sort((a, b) => b.capacity - a.capacity).slice(0, SHOWN);
    const dearer = (cost) => (budget && cost !== null && cost > budget ? cost - budget : null);
    return { status: "too_small", listings: largest.map((l) => ({ ...l, over: dearer(costOf(l, guests)) })) };
  }

  const priced = fits.map((l) => ({ ...l, cost: costOf(l, guests) })).sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity));
  let chosen = priced;
  if (budget) {
    const within = priced.filter((l) => l.cost !== null && l.cost <= budget);
    const above = priced.filter((l) => l.cost !== null && l.cost > budget);
    if (within.length) chosen = within;
    else if (above.length) chosen = above;
    if (status === "found") status = within.length ? "within" : above.length ? "nearest" : "found";
  }
  // Cheapest first, but the best rated option that fits is always one of the cards
  const shown = chosen.slice(0, SHOWN);
  const rated = (l) => l.rating ?? 0;
  const best = chosen.reduce((top, l) => (rated(l) > rated(top) ? l : top), chosen[0]);
  const bestShown = Math.max(...shown.map(rated));
  if (rated(best) > bestShown) shown[shown.length - 1] = best;
  return {
    status,
    listings: shown.map(({ cost, services, ...l }) => ({ ...l, over: budget && cost > budget ? cost - budget : null })),
  };
}

const APPROXIMATE = {
  ar: "الأسعار تقريبية، بتتأكد مع المحل قبل الحجز.",
  en: "Prices are approximate; confirm with the business before booking.",
};

/** What the cards cannot say themselves: the cost for this many guests, the best rating, estimates */
function extrasFor(listings, language, { guests } = {}, costs = new Map()) {
  const ar = language === "ar";
  const lines = [];
  // Only where the card's own price is not already the price for these guests
  const forGuests = listings.filter((l) => guests && costs.get(l.id) != null && costs.get(l.id) !== Number(l.priceAmount));
  if (forGuests.length) {
    const each = forGuests.map((l) => `${ar ? l.titleAr || l.titleEn : l.titleEn || l.titleAr} ${costs.get(l.id)}`);
    lines.push(ar ? `لـ${guests} معزوم تقريباً (دينار): ${each.join("، ")}.` : `For ${guests} guests, about (JOD): ${each.join(", ")}.`);
  }
  const rated = listings.filter((l) => l.rating != null);
  if (rated.length > 1) {
    const best = rated.reduce((top, l) => (l.rating > top.rating ? l : top));
    if (rated.some((l) => l.rating < best.rating)) {
      const title = ar ? best.titleAr || best.titleEn : best.titleEn || best.titleAr;
      lines.push(ar ? `أعلى تقييم بينهم «${title}» (${best.rating} على Google Maps).` : `The best rated of these is "${title}" (${best.rating} on Google Maps).`);
    }
  }
  if (listings.some((l) => l.priceApproximate)) lines.push(APPROXIMATE[ar ? "ar" : "en"]);
  return lines.map((line) => `\n${line}`).join("");
}

/** One honest line above the cards. */
function noteFor({ status, listings }, { city, budget, guests }, category, language) {
  const ar = language === "ar";
  const name = ar ? category.nameAr : category.nameEn;
  const place = city ? (ar ? ` ب${CITY_AR[city]}` : ` in ${city[0].toUpperCase()}${city.slice(1)}`) : "";
  const over = listings[0]?.over;
  if (status === "none") return ar ? `لسا ما في إعلانات بقسم «${name}» على الموقع.` : `There are no listings under ${name} yet.`;
  // The app serves Irbid for now: say that, not "other cities"
  if (status === "other_city" && listings.every((l) => cityKey(l.city) === "irbid")) {
    return ar ? `حالياً ما في إشي${place}، شغلنا بإربد بس. هاي من «${name}» بإربد:` : `We only serve Irbid for now, so nothing${place}. ${name} in Irbid:`;
  }
  if (status === "other_city") return ar ? `ما في إشي بقسم «${name}»${place} هلأ. هاي من مدن تانية:` : `Nothing under ${name}${place} yet. These are in other cities:`;
  if (status === "too_small") {
    const dear = over ? (ar ? ` وكمان أعلى من ميزانيتك بـ ${over} دينار.` : ` They are also ${over} JOD over your budget.`) : "";
    return (ar ? `ما في إشي${place} بيساع ${guests}. هاي أكبر الخيارات بقسم «${name}»:` : `Nothing${place} holds ${guests}. These are the largest under ${name}:`) + dear;
  }
  if (status === "within") return ar ? `من «${name}»${place} ضمن ميزانيتك (${budget} دينار):` : `${name}${place} within your ${budget} JOD:`;
  if (status === "nearest") {
    return ar
      ? `ما في إشي${place} ضمن ${budget} دينار. أقرب سعر أعلى بـ ${over} دينار:`
      : `Nothing under ${name}${place} within ${budget} JOD. The nearest is ${over} JOD more:`;
  }
  return ar ? `هاي من «${name}»${place}:` : `${name}${place}:`;
}

/**
 * One line when the event has several services: the budget has to cover all of them.
 * `missing` names the services with no price to add, so the sum is never passed off as complete.
 */
function totalNote(cheapest, budget, language, missing = []) {
  if (!budget || !cheapest.length || cheapest.length + missing.length < 2) return "";
  const total = cheapest.reduce((sum, cost) => sum + cost, 0);
  const over = total - budget;
  if (language === "ar") {
    const rest = over > 0 ? `، أعلى من ميزانيتك بـ ${over}` : missing.length ? "" : ` من ميزانيتك ${budget}`;
    const without = missing.length ? `، بدون ${missing.join(" و")} لأنه ما إله سعر متاح` : "";
    return `أرخص مجموع للخدمات مع بعض: ${total} دينار${rest}${without}.`;
  }
  const rest = over > 0 ? `, ${over} over your budget` : missing.length ? "" : ` of your ${budget}`;
  const without = missing.length ? `, without ${missing.join(" and ")}, which has no price to add` : "";
  return `Cheapest total together: ${total} JOD${rest}${without}.`;
}

module.exports = { rank, wantedServices, noteFor, costOf, tierFor, totalNote, extrasFor, APPROXIMATE };
