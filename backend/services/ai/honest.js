// What the server says itself when the model's words would not match what is on screen:
// nothing shown yet, no hall big enough, or a plan above the budget.
const { searchPublicListings } = require("../marketplace.service");

// A reply that announces cards or a plan
const ANNOUNCES = /start(?:ing|er) (?:set|lineup|list|plan|point)|first (?:suggestion|plan|set)|here(?:’|'|)s (?:a|an|some|the)\b|\b(?:below|lined up)\b|شوف(?:ي)? تحت|خطة أولية|اقتراح أولي|رتبت(?:لك)?|هاي (?:أول )?(?:اقتراح|مجموعة|قائمة)/i;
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
async function nothingShown({ reply, message, updates, details, language }) {
  const announces = ANNOUNCES.test(reply);
  const told = updates.budget != null || updates.guests != null || Boolean(updates.eventType);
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
    : !details.budget
      ? ar ? "قديش ميزانيتك؟" : "What is your budget?"
      : ar ? "اختار الخدمات اللي بدك ياها من تحت." : "Pick the services you want below.";
  return warning ? `${start}${ask}\n${warning}` : `${start}${ask}`;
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
  if (details.budget && total > details.budget) {
    lines.push(
      ar
        ? `الخطة اللي تحت مجموعها ${total} دينار، يعني فوق ميزانيتك بـ ${total - details.budget}. شيل خدمة أو زيد الميزانية.`
        : `The plan below comes to ${total} JOD, ${total - details.budget} over your budget. Drop a service or raise the budget.`
    );
  }
  return lines.length ? lines.join("\n") : null;
}

module.exports = { nothingShown, planProblem };
