// The plan shown under an answer: what each service costs for THIS event, and one
// recommended business per service so that the whole plan fits the budget when it can.
const { costOf, tierFor } = require("./recommend");

const EVENT_WORDS = {
  wedding: /عرس|[أا]عراس|[أا]فراح|عريس|عروس|زفاف/,
  engagement: /خطوب/,
  graduation: /تخرج/,
  birthday: /عيد ميلاد|[أا]عياد ميلاد/,
};
// Where "we cover events" is not enough: a wedding needs someone who says they shoot weddings
const NEEDS_WEDDING_WORK = ["photography", "videography", "studios"];
const WEDDING_WORK = /عرس|[أا]عراس|[أا]فراح|عرسان|خطوب|عقد قران/;

// A wedding day itself, not the groom's evening or the henna
const WEDDING_DAY = /عرس|[أا]عراس|[أا]فراح|زفاف/;

/** The listed price names another occasion, or a wedding needs a price for wedding work */
function needsOwnPrice(listing, eventType) {
  const listed = listing.priceFor || "";
  if (!EVENT_WORDS[eventType] || EVENT_WORDS[eventType].test(listed)) return false;
  if (Object.values(EVENT_WORDS).some((words) => words.test(listed))) return true;
  return eventType === "wedding" && NEEDS_WEDDING_WORK.includes(listing.category?.slug);
}

/** -> { cost, tier, what, suitable }: the price for this event and what it pays for */
function priceFor(listing, { guests, eventType }) {
  const services = Array.isArray(listing.services) ? listing.services : [];
  const tier = tierFor(listing, guests);
  const wedding = eventType === "wedding" || eventType === "engagement";
  const offersIt =
    !(wedding && NEEDS_WEDDING_WORK.includes(listing.category?.slug) && services.length) ||
    WEDDING_WORK.test([listing.priceFor, ...services.map((s) => s.name)].join(" "));
  // "مش مؤكد" in the listed line: never recommended while a confirmed one exists
  const suitable = offersIt && !/مش مؤكد/.test(listing.priceFor || "");
  if (tier) return { cost: tier.cost, tier: tier.guests, what: tier.name, suitable };
  if (needsOwnPrice(listing, eventType) && listing.pricingType !== "PER_PERSON") {
    const words = eventType === "wedding" ? WEDDING_DAY : EVENT_WORDS[eventType];
    const own = services.filter((s) => words.test(s.name) && Number(s.min) > 0).sort((a, b) => Number(a.min) - Number(b.min))[0];
    if (own) return { cost: Number(own.min), what: own.name, suitable };
    // Nothing listed for this occasion (an engagement cake for a birthday): keep it, and say so
    return { cost: costOf(listing, guests), what: listing.priceFor || null, suitable, otherEvent: true };
  }
  return { cost: costOf(listing, guests), what: listing.priceFor || null, suitable };
}

// The services that are worth a better choice first, when the budget has room
const FIRST = ["venues", "photography", "catering", "videography", "decor"];
const weight = (slug) => (FIRST.includes(slug) ? FIRST.indexOf(slug) : FIRST.length);
const rated = (o) => o.rating ?? 0;

/**
 * @param {{slug: string, options: object[]}[]} groups options carry `id`, `cost`, `rating`, `suitable`
 * @returns {Map<string, {id: string, reason: "rated"|"cheapest"|"only"}>}
 */
function choose(groups, budget) {
  const usable = groups.map(({ slug, options }) => {
    const fit = options.filter((o) => o.suitable && o.cost !== null);
    const pool = fit.length ? fit : options;
    const byPrice = [...pool].sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity) || rated(b) - rated(a));
    return { slug, pool: byPrice, pick: byPrice[0] };
  }).filter((g) => g.pick);
  let spare = budget ? budget - usable.reduce((sum, g) => sum + (g.pick.cost ?? 0), 0) : 0;
  for (const g of [...usable].sort((a, b) => weight(a.slug) - weight(b.slug))) {
    if (spare <= 0 || g.pick.cost === null) continue;
    const better = g.pool
      .filter((o) => o.cost !== null && o.cost - g.pick.cost <= spare && rated(o) > rated(g.pick))
      .sort((a, b) => rated(b) - rated(a) || a.cost - b.cost)[0];
    if (!better) continue;
    spare -= better.cost - g.pick.cost;
    g.pick = better;
  }
  return new Map(
    usable.map(({ slug, pool, pick }) => {
      const reason = pool.length === 1 ? "only" : pool.every((o) => rated(o) <= rated(pick)) && pick.rating != null ? "rated" : "cheapest";
      return [slug, { id: pick.id, reason }];
    })
  );
}

const ids = (picks) => new Map([...picks].map(([slug, p]) => [slug, p.id]));

/** The highest rated suitable business for each service, the cheaper one on a tie. */
function topRated(groups) {
  return new Map(
    groups.flatMap(({ slug, options }) => {
      const fit = options.filter((o) => o.suitable && o.cost !== null);
      const [first] = [...(fit.length ? fit : options)].sort((a, b) => rated(b) - rated(a) || (a.cost ?? Infinity) - (b.cost ?? Infinity));
      return first ? [[slug, first.id]] : [];
    })
  );
}

/** Three ways to fill the same services: lowest price, best within the budget, highest rated. */
function levels(groups, budget) {
  return { saver: ids(choose(groups, 0)), balanced: ids(choose(groups, budget)), best: topRated(groups) };
}

// A cake's price buys one cake, and no listing says how many it serves: say so to a crowd
const SMALL_PARTY = 20;
function oneCake({ what, tier, pricingType, services }, guests) {
  if (!(guests > SMALL_PARTY) || tier || pricingType === "PER_PERSON" || !/كيك|قالب|جاتو/.test(what || "")) return null;
  const each = Number((services || []).find((s) => s.unit === "للشخص" && Number(s.min) > 0)?.min) || null;
  const all = each && Math.round(each * guests);
  return {
    ar: `هاد سعر كيكة وحدة، والإعلان ما بيقول لكم شخص بتكفي، فاسأل المحل.${each ? ` ضيافة الحلو عندهم من ${each} دينار للشخص، يعني حوالي ${all} دينار لـ${guests}.` : ""}`,
    en: `This is the price of one cake, and the listing does not say how many it serves, so ask them.${each ? ` Their sweets per guest start at ${each} JOD, about ${all} JOD for ${guests}.` : ""}`,
  };
}

module.exports = { priceFor, choose, levels, oneCake };
