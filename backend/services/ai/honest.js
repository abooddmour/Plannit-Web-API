// What the server says itself when the model's words would not match what is on screen:
// nothing shown yet, no hall big enough, or a plan above the budget.
const { searchPublicListings } = require("../marketplace.service");
const { readRequest } = require("./intent");

// A reply that announces cards or a plan
const ANNOUNCES = /start(?:ing|er) (?:set|lineup|list|plan|point)|first (?:suggestion|plan|set)|here(?:’|'|)s (?:a|an|some|the)\b|\b(?:below|lined up)\b|شوف(?:ي)? تحت|خطة أولية|اقتراح أولي|رتبت(?:لك)?|هدول (?:خدمات|اهم|أهم)|هاي (?:أول )?(?:اقتراح|مجموعة|قائمة)/i;
// Offering to show what is already under the reply
const OFFERS = /(?:تحب(?:ي|وا)?|بتحب(?:ي|وا)?|بدك(?:م)?|بدكو|حابب(?:ة|ين)?|جاهز|خليني|أقدر)[^.!؟?\n]*(?:تشوف|أشوف|نشوف|أطلع|نطلع|أعرض|نعرض|اعرض|أورجيك|نورجيك|تطلع على)[^.!؟?\n]*[؟?]|\b(?:would you like|do you want|want me|shall i|should i|can i|ready)\b[^.!?\n]*\b(?:see|show|pull up|view|look at)\b[^.!?\n]*\?/i;
const offersWhatIsShown = (reply) => OFFERS.test(reply);

// "you will need a hall, a DJ and sweets" above cards that show none of the last two
const LEFT_OUT = /(شل|بدون|بلا |ما في|مش |removed|without|dropped|\bno\b|\bnot\b)/i;
function namesUnshown(reply, groups, removed = []) {
  const shown = new Set([...groups.map((g) => g.category), ...removed]);
  // Questions and what was taken out are not claims about the cards
  return reply
    .split(/(?<=[.!?؟\n])/)
    .filter((part) => !/[?؟]\s*$/.test(part) && !LEFT_OUT.test(part))
    .some((part) => readRequest(part).services.some((slug) => !shown.has(slug)));
}

// Every business is in one city, so asking for it leads nowhere
const ASKS_CITY = /(?:مدين[ةه]|بأي منطق[ةه])[^.!\n]*[?؟]|\b(?:which|what) city\b[^.!\n]*\?/i;
const QUESTION = /[?؟]|(?:^|\s)(?:كيف|ليش|وين|متى|قديش|بكم|هل|شو)(?=\s|$)|^\s*(?:how|why|where|when|what|is|are|can|do|does)\b/i;

const known = (details, ar) =>
  [
    details.guests && (ar ? `${details.guests} معزوم` : `${details.guests} guests`),
    details.budget && (ar ? `ميزانيتك ${details.budget} دينار` : `a budget of ${details.budget} JOD`),
  ].filter(Boolean).join(ar ? "، و" : " and ");

async function largestHall() {
  const { listings } = await searchPublicListings({ category: "venues", page: 1, limit: 200 });
  return Math.max(0, ...listings.map((l) => l.capacity || 0));
}

const noHall = (guests, largest, ar) =>
  ar
    ? `انتبه: ولا قاعة على الموقع بتساع ${guests}، أكبرها بتساع ${largest}.`
    : `Note: no hall on the site holds ${guests}; the largest holds ${largest}.`;

/** Nothing is shown under the reply: what to say instead, or null to keep the model's words. */
async function nothingShown({ reply, message, updates, details, language, failed = false }) {
  // No usable reply at all counts like an announcement: the server asks for the next detail
  const told = updates.budget != null || updates.guests != null || Boolean(updates.eventType);
  const announces = (failed && told) || ANNOUNCES.test(reply) || ASKS_CITY.test(reply);
  if (!announces && (!told || QUESTION.test(message))) return null;
  const ar = language === "ar";
  // A model copies the server's earlier warning; only the one written here is kept
  reply = reply.replace(/\n\s*(?:note|ملاحظة|انتبه)\s*:[^\n]*/gi, "").trim();
  const largest = details.guests ? await largestHall() : 0;
  const warning = largest && details.guests > largest ? noHall(details.guests, largest, ar) : "";
  // A reply that already asks for the next detail stands, with the warning under it
  if (!announces && (/[?؟]/.test(reply) || details.eventType)) return warning ? `${reply}\n${warning}` : null;
  const facts = known(details, ar);
  const start = facts ? (ar ? `تمام، ${facts}. ` : `Got it, ${facts}. `) : "";
  const ask = !details.eventType
    ? ar ? "شو المناسبة؟ اكبسها تحت وبرتبلك خطة." : "What is the occasion? Tap it below and I will build a plan."
    : !details.guests
      ? ar ? "قديش عدد المعازيم؟" : "How many guests?"
      : !details.budget
        ? ar ? "قديش ميزانيتك؟" : "What is your budget?"
        : ar ? "اختار الخدمات اللي بدك ياها من تحت." : "Pick the services you want below.";
  return warning ? `${start}${ask}\n${warning}` : `${start}${ask}`;
}

const EVENT_NAMES = {
  wedding: ["عرس", "a wedding"], engagement: ["خطوبة", "an engagement"],
  graduation: ["تخرج", "a graduation"], birthday: ["عيد ميلاد", "a birthday"],
};

/** The customer corrected the occasion: the server confirms it, since models get this backwards. */
function occasionChanged(details, language, shown) {
  const ar = language === "ar";
  const name = EVENT_NAMES[details.eventType][ar ? 0 : 1];
  const next = shown
    ? ar ? "عدّلت الخطة تحت." : "I updated the plan below."
    : !details.guests
      ? ar ? "قديش عدد المعازيم؟" : "How many guests?"
      : !details.budget
        ? ar ? "قديش ميزانيتك؟" : "What is your budget?"
        : ar ? "اختار الخدمات اللي بدك ياها من تحت." : "Pick the services you want below.";
  return ar ? `تمام، المناسبة ${name}. ${next}` : `Got it, it is ${name}. ${next}`;
}

const LEVELS = { saver: ["الاقتصادية", "saver"], balanced: ["المتوازنة", "balanced"], best: ["الأعلى تقييماً", "top rated"] };

// The other ways to fill the same services, so the answer holds whichever the customer has tapped
function otherLevels(groups, ar) {
  const totalOf = (level) =>
    groups.reduce((sum, g) => sum + ((g.listings.find((l) => l.id === g.levels?.[level]) || g.listings[0])?.cost || 0), 0);
  const all = Object.keys(LEVELS).map((level) => [level, totalOf(level)]);
  if (new Set(all.map(([, total]) => total)).size < 2) return "";
  const list = all.map(([level, total]) => `${LEVELS[level][ar ? 0 : 1]} ${total}`).join(" · ");
  return ar ? `\nالخطط التلاتة (دينار): ${list}.` : `\nThe three plans (JOD): ${list}.`;
}

/** "What is the total?": added up from the plan under the reply, not left to the model. */
function totalAnswer(groups, details, language) {
  const ar = language === "ar";
  const total = groups.reduce((sum, g) => sum + (g.listings[0]?.cost || 0), 0);
  if (!total) return null;
  const unpriced = groups.filter((g) => g.listings.length && g.listings[0].cost == null).map((g) => g.name);
  const left = details.budget ? details.budget - total : null;
  const lines = [ar ? `مجموع الخطة اللي تحت ${total} دينار` : `The plan below adds up to ${total} JOD`];
  if (left !== null) {
    lines.push(
      left >= 0
        ? ar ? `، من ميزانيتك ${details.budget}، يعني بيضل معك ${left}.` : ` of your ${details.budget} JOD budget, so ${left} is left.`
        : ar ? `، يعني فوق ميزانيتك بـ ${-left}.` : `, ${-left} over your budget.`
    );
  } else lines.push(".");
  if (unpriced.length) lines.push(ar ? ` بدون ${unpriced.join(" و")} لأنه سعرها مش محدد.` : ` Not counted (no price): ${unpriced.join(", ")}.`);
  if (groups.some((g) => g.listings[0]?.oneCake)) lines.push(ar ? " الكيك محسوب كيكة وحدة بس." : " The cake is counted as one cake only.");
  return lines.join("") + otherLevels(groups, ar);
}

/** "Anything cheaper?": the plan under the reply is the lowest priced one. */
function cheapestAnswer(groups, language, budget) {
  const total = groups.reduce((sum, g) => sum + (g.listings[0]?.cost || 0), 0);
  if (!total) return null;
  if (budget && total > budget) {
    return language === "ar"
      ? `هاي أوفر خطة بلاقيها لهالخدمات: مجموعها ${total} دينار، يعني فوق ميزانيتك بـ ${total - budget}. شيل خدمة أو زيد الميزانية.`
      : `This is the lowest priced plan I can find for these services: ${total} JOD, ${total - budget} over your budget. Drop a service or raise the budget.`;
  }
  return language === "ar"
    ? `هاي أوفر خطة بلاقيها لهالخدمات: مجموعها ${total} دينار. إذا بدك أقل كمان، شيل خدمة.`
    : `This is the lowest priced plan I can find for these services: ${total} JOD. To go lower, drop a service.`;
}

/** A plan that does not fit: say so in the reply itself. null when it fits. */
function planProblem(groups, details, language) {
  const ar = language === "ar";
  const lines = [];
  const halls = groups.find((g) => g.category === "venues")?.listings || [];
  if (details.guests && halls.length && halls.every((l) => l.capacity && l.capacity < details.guests)) {
    lines.push(noHall(details.guests, Math.max(...halls.map((l) => l.capacity)), ar));
  }
  const total = groups.reduce((sum, g) => sum + (g.listings[0]?.cost || 0), 0);
  if (details.budget && total > details.budget && groups.length === 1) {
    // One service: its cheapest fitting choice is already dearer than the whole budget
    const over = total - details.budget;
    lines.push(
      ar
        ? `أوفر خيار بقسم «${groups[0].name}» تحت ${total} دينار، يعني فوق ميزانيتك بـ ${over}.`
        : `The lowest priced choice under ${groups[0].name} is ${total} JOD, ${over} over your budget.`
    );
  } else if (details.budget && total > details.budget) {
    lines.push(
      ar
        ? `الخطة اللي تحت مجموعها ${total} دينار، يعني فوق ميزانيتك بـ ${total - details.budget}. شيل خدمة أو زيد الميزانية.`
        : `The plan below comes to ${total} JOD, ${total - details.budget} over your budget. Drop a service or raise the budget.`
    );
  }
  return lines.length ? lines.join("\n") : null;
}

module.exports = { namesUnshown, offersWhatIsShown, nothingShown, planProblem, totalAnswer, cheapestAnswer, occasionChanged, EVENT_NAMES };
