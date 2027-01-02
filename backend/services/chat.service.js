const config = require("../config/env");
const { prisma } = require("../lib/prisma");
const { buildTargets } = require("./ai/providers");
const { createRouter } = require("./ai/router");
const { trimHistory, systemPrompt, MAX_MESSAGES } = require("./ai/prompt");
const { inventsPrice } = require("./ai/priceGuard");
const { claimsBooking, deniesWhatExists } = require("./ai/bookingGuard");
const { readGuests } = require("./ai/named");
const { fold, spokenDay, applyUpdates, parseModelOutput, isArabic, mostlyArabic, languageOf, spokenLanguage, SERVICES, STARTER_SERVICES } = require("./ai/details");
const { listingsFor } = require("./ai/suggestions");
const { introFor, asksCheaper } = require("./ai/named");
const { namesUnshown, offersWhatIsShown, nothingShown, planProblem, totalAnswer, cheapestAnswer, occasionChanged, EVENT_NAMES } = require("./ai/honest");
const { newOccasion, readRequest, readEvent, asksStatus, readCorrection, asksTotal, asksToBook, asksOthers, asksToChange, asksNewDate, followsUpPlan } = require("./ai/intent");
const { tidyReply, dropPointer, askForService } = require("./ai/tidy");
const { impossibleDate, BAD_DATE, asksPriceGuarantee, PRICES_APPROXIMATE, asksAnswered, cateringTotal, asksDeposit, DEPOSIT_TERMS, halfPerson, WHOLE_PEOPLE, noMoney, nothingFree, asksEntertainer, NO_ENTERTAINERS, asksVenueRules, VENUE_RULES_ANSWER, asksPayment, PAYMENT_ANSWER, asksCommission, COMMISSION_ANSWER, asksFuneral, NO_FUNERALS, foreignBudget, converted, recall, asksNear, NOT_BY_DISTANCE, readHeadCount, asksCancelIt, NOTHING_TO_CANCEL, asksCapacity, asksServings, SERVINGS_UNKNOWN } = require("./ai/facts");
const { PUBLIC_LISTING_WHERE } = require("./marketplace.service");
const { ApiError } = require("../utils/ApiError");

const HISTORY_LIMIT = 50;

const SERVICE_NAMES = {
  venues: "القاعة", photography: "التصوير", videography: "الفيديو", dresses: "الفستان", menswear: "البدلة",
  "beauty-makeup": "المكياج", decor: "الديكور", catering: "الضيافة", "cakes-sweets": "الكيك والحلويات",
  flowers: "الورد", "djs-music": "الدي جي", studios: "الاستوديو", planners: "المنظم", invitations: "الدعوات",
  transportation: "المواصلات",
};

const GONE = { ar: "الإعلانات اللي كانت هون ما عادت متاحة.", en: "The listings shown here are no longer available." };

// Above a full plan the reply is one short line: the plan itself names everything
const PLAN_INTRO = {
  ar: "رتبتلك خطة أولية تحت. بدّل أي خيار، أو اكبس «احجز» على اللي بعجبك.",
  en: "Here is a first plan. Swap any option, or press Book on the ones you like.",
};

// The user's own requests, written by the server with the business named
const NO_REQUESTS = { ar: "ما عندك طلبات حجز لسا. لما تطلعلك الخدمة اكبس «احجز».", en: "You have no booking requests yet. Press Book on a service when it shows." };
const STATUS = {
  PENDING: { ar: "بانتظار الرد", en: "waiting for a reply" },
  ACCEPTED: { ar: "مقبول", en: "accepted" },
  DECLINED: { ar: "مرفوض", en: "declined" },
  CANCELLED: { ar: "ملغى", en: "cancelled" },
};

// How the newest request stands, without naming the business
const latest = (b, language) =>
  language === "ar"
    ? `آخر طلب إلك (بتاريخ ${b.date}): ${STATUS[b.status].ar}. التفاصيل في «حجوزاتي».`
    : `Your latest request (for ${b.date}) is ${STATUS[b.status].en}. Details are in My bookings.`;

// The names go in a note under the reply, not in the reply: the model reads replies, not notes
function statusGroups(bookings, language) {
  if (!bookings.length) return [];
  const note = bookings.map((b) => `• ${b.title[language]}، ${b.date}: ${STATUS[b.status][language]}`).join("\n");
  return [{ category: "bookings", note: language === "en" ? note.replaceAll("،", ",") : note, listings: [] }];
}

const SHOWN_BELOW = {
  ar: "هاي الخيارات تحت. اكبس «احجز» على اللي بعجبك.",
  en: "Here are the options. Press Book on the one you like.",
};

// "احجزلي ياها": models answer this loosely, so the server says how booking works
const HOW_TO_BOOK = "ما بحجز لحالي، بس الموضوع سهل: اكبس «احجز» على الخيار اللي بعجبك تحت وأكد الطلب، وبتتابعه من «حجوزاتي».";
const removedLine = (names) => `تمام، شلت ${names.join(" و")}. هاي الخطة المعدّلة تحت.`;

// Cancelling and changing happen on "My bookings": the server says so itself, no model
const CHANGE_BOOKING = {
  ar: "ما بقدر ألغي أو أعدّل حجز من الشات. افتح «حجوزاتي» واكبس «إلغاء الطلب»، ولتغيير التاريخ ألغيه وابعت طلب جديد.",
  en: "I can't cancel or change a booking from the chat. Open My bookings and press Cancel request; for a new date, cancel it and send a new request.",
};

// Used when no reply could even be read
const TRY_AGAIN = { ar: "ما زبط الرد هالمرة، جرّب كمان مرة.", en: "That reply did not come through, please try again." };

// Used when a model's reply had to be rejected
const NO_PRICES = {
  ar: "الأسعار الحقيقية كلها على صفحة «استكشف». ولما تحكيلي شو الخدمة بتطلعلك البطاقات تحت.",
  en: "All real prices are on the Explore page. Name a service and its cards show below.",
};
const NO_BOOKING = {
  ar: "ما بحجز لحالي. لما تطلعلك بطاقة الخدمة اكبس «احجز» وأكد الطلب بنفسك، وبتتابعه من «حجوزاتي».",
  en: "I don't book by myself. When a service card shows, press Book and confirm the request; follow it in My bookings.",
};

const targets = buildTargets(config.ai);
const router = createRouter(targets);

if (!targets.length && !config.isTest) {
  console.warn("[ai] no AI provider key is set: chat will answer 'unavailable'");
}

// The newest `limit` messages of one account, oldest first
async function recentMessages(userId, limit) {
  const rows = await prisma.chatMessage.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });
  return rows.reverse().map((row) => ({
    id: row.id,
    role: row.role.toLowerCase(),
    content: row.content,
    createdAt: row.createdAt,
    updates: row.updates || undefined,
    suggestions: row.suggestions || undefined,
  }));
}

async function savedDetails(userId) {
  const row = await prisma.chatEventMemory.findUnique({ where: { userId } });
  return row?.details || {};
}

function saveDetails(userId, details) {
  return prisma.chatEventMemory.upsert({ where: { userId }, create: { userId, details }, update: { details } });
}

async function history(userId) {
  const [messages, details] = await Promise.all([recentMessages(userId, HISTORY_LIMIT), savedDetails(userId)]);
  // Old cards are shown only while their listing is still public
  const ids = messages.flatMap((m) => m.suggestions || []).flatMap((group) => group.listings.map((l) => l.id));
  const rows = ids.length
    ? await prisma.listing.findMany({ where: { ...PUBLIC_LISTING_WHERE, id: { in: ids } }, select: { id: true } })
    : [];
  const visible = new Set(rows.map((row) => row.id));
  const current = (groups) => groups?.map((group) => {
    const listings = group.listings.filter((l) => visible.has(l.id));
    // A line about cards must not outlive all of them
    const gone = group.listings.length && !listings.length;
    return { ...group, listings, note: gone ? GONE[isArabic(group.note) ? "ar" : "en"] : group.note };
  });
  return { messages: messages.map(({ updates, suggestions, ...message }) => ({ ...message, suggestions: current(suggestions) })), details };
}

// The line the chat shows after a request was sent. Written here, from the stored booking,
// so it survives a reload; it names no listing because the chat history is read by the model.
async function noteBooking(userId, { bookingId, language }) {
  const booking = await prisma.bookingRequest.findFirst({
    where: { id: bookingId, customerId: userId },
    select: { eventDate: true },
  });
  if (!booking) throw ApiError.notFound("Booking not found");
  const date = booking.eventDate.toISOString().slice(0, 10);
  // In the language the conversation is in, which may not be the app's
  const last = await prisma.chatMessage.findFirst({ where: { userId, role: "USER" }, orderBy: [{ createdAt: "desc" }] });
  const content =
    (last ? isArabic(last.content) : language === "ar")
      ? `انبعت طلب الحجز بتاريخ ${date}. هلأ بانتظار رد صاحب المكان، وبتتابعه من «حجوزاتي».`
      : `Your booking request for ${date} was sent. It waits for the provider's reply; follow it in My bookings.`;
  // One line per booking, however often the page asks
  const id = `booked_${bookingId}`;
  await prisma.chatMessage.upsert({ where: { id }, create: { id, userId, role: "ASSISTANT", content }, update: {} });
}

async function clear(userId) {
  await prisma.$transaction([
    prisma.chatMessage.deleteMany({ where: { userId } }),
    prisma.chatEventMemory.deleteMany({ where: { userId } }),
  ]);
}

// Where the user's latest booking requests stand, so the chat can answer "what happened?"
async function bookingsOf(userId) {
  const rows = await prisma.bookingRequest.findMany({
    where: { customerId: userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 5,
    select: { status: true, eventDate: true, listingTitleAr: true, listingTitleEn: true },
  });
  return rows.map((row) => ({
    status: row.status,
    date: row.eventDate.toISOString().slice(0, 10),
    title: { ar: row.listingTitleAr || row.listingTitleEn, en: row.listingTitleEn || row.listingTitleAr },
  }));
}

// The tapped choices as changes to the event: a tapped service list replaces the saved one
function fromPicks({ services, ...fields } = {}) {
  if (!services) return fields;
  return { ...fields, addServices: services, removeServices: SERVICES.filter((s) => !services.includes(s)) };
}

// An event with a budget (or tapped choices) but no service yet gets a starting set at once,
// instead of one more question before anything is shown. It does not matter which of the two
// was said last.
function starterFor(updates, details, tapped) {
  const justSaid = updates.budget != null || Boolean(updates.eventType && details.budget);
  if (details.services?.length || updates.removeServices || (!tapped && !justSaid)) return null;
  return STARTER_SERVICES[details.eventType] || null;
}

// "2000" alone, once the guests are known and the budget is not, is the budget. Models
// often read it as a new guest count.
function readBareNumber(message, known, updates) {
  const text = message
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
    .trim()
    // "2,000", "2k", "2000 JD" are the same bare amount
    .replace(/(\d),(?=\d{3})/g, "$1")
    .replace(/\s*(?:jd|jod)$/i, "")
    .replace(/^(\d+(?:\.\d+)?)k$/i, (_, n) => String(Math.round(n * 1000)));
  if (!/^\d{3,6}$/.test(text) || !known.guests || known.budget || updates.budget != null) return;
  updates.budget = Number(text);
  delete updates.guests;
}

// "no, 100" corrects whichever number was said last: the guests or the budget
function readFixedNumber(message, earlier, updates) {
  const text = message.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) % 16)).trim();
  const found = /^(?:(?:no|nope|sorry|actually|i meant?|make it|لا|قصدي|غلط)[\s,،]+)+(\d{2,6})\s*[.!]*$/i.exec(text);
  if (!found) return;
  const last = [...earlier].reverse().find((m) => m.updates?.guests || m.updates?.budget)?.updates;
  if (!last || (last.guests && last.budget)) return;
  delete updates.guests;
  delete updates.budget;
  updates[last.guests ? "guests" : "budget"] = Number(found[1]);
}

// Guests, budget and occasion written in digits and plain words
function plainFacts(message) {
  const text = message.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) % 16));
  const guests = readGuests(message) || Number(/(\d{2,5})\s*(?:معزوم|معازيم|ضيف|زلمة)/.exec(text)?.[1]) || null;
  const budget = Number(/(?:ميزاني\S*|budget(?: is| of)?)\s*(\d{3,6})|(\d{3,6})\s*(?:دينار|ليرة|jds?\b|jod\b)/i.exec(text)?.slice(1).find(Boolean)) || null;
  const eventType = readEvent(message);
  return { ...(guests && { guests }), ...(budget && { budget }), ...(eventType && { eventType }) };
}

// -> { reply, details } or null when no model could answer
async function answer(messages, language, known, bookings, picked = {}) {
  const now = new Date();
  let accepted;
  let claimed = false;
  let unpriced = false;
  const replyIn = languageOf(messages.at(-1).content, language);
  // Latin letters with digits inside words is Arabic typed in Latin ("7ajez"): Arabic is right then
  const english = replyIn === "en" && !/[a-z][235679][a-z]|\b[235679][a-z]{2}/i.test(messages.at(-1).content);
  let rejected;
  const request = readRequest(messages.at(-1).content);
  const result = await router.complete(
    [{ role: "system", content: systemPrompt({ language, replyIn, now, details: known, bookings }) }, ...trimHistory(messages)],
    {
      // Groq answers first. AI_ARABIC_PROVIDER=gemini tries Gemini first for Arabic replies
      prefer: replyIn === "ar" ? process.env.AI_ARABIC_PROVIDER || undefined : undefined,
      accept: (text) => {
        const output = parseModelOutput(text);
        if (!output) return false;
        // A service named in the message is recorded even when the model missed it
        // A model list that shares nothing with the words ("بيزين" read as catering) is dropped.
        // A hall alone proves nothing: it is often just where the other service happens.
        const theirServices = Array.isArray(output.updates.addServices) ? output.updates.addServices : [];
        const misread =
          request.services.some((slug) => slug !== "venues") && !theirServices.some((slug) => request.services.includes(slug));
        // A planner or a studio the words never mention is the model's own idea
        const asked = theirServices.filter((slug) => !["planners", "studios"].includes(slug) || request.services.includes(slug));
        const named = [...new Set([...(misread ? [] : asked), ...request.services])];
        const updates = { ...output.updates, addServices: named };
        if (!named.length) delete updates.addServices;
        // Asking where a request stands changes nothing in the plan
        if (asksStatus(messages.at(-1).content)) {
          delete updates.addServices;
          delete updates.removeServices;
        }
        readBareNumber(messages.at(-1).content, known, updates);
        readFixedNumber(messages.at(-1).content, messages.slice(0, -1), updates);
        const headCount = readHeadCount(messages.at(-1).content, updates);
        if (asksCapacity(messages.at(-1).content)) delete updates.guests;
        const day = !updates.date && spokenDay(messages.at(-1).content);
        if (day) updates.date = day;
        // "just the hall and a cake": everything else leaves the plan
        if (request.only) {
          updates.addServices = request.services;
          updates.removeServices = SERVICES.filter((slug) => !request.services.includes(slug));
        }
        const foreign = foreignBudget(messages.at(-1).content);
        if (foreign) updates.budget = foreign.jod;
        Object.assign(updates, picked); // what was tapped wins over what the model read
        const occasion = !known.eventType && !("eventType" in updates) && readEvent(messages.at(-1).content);
        if (occasion) updates.eventType = occasion;
        const corrected = readCorrection(messages.at(-1).content);
        if (corrected) updates.eventType = corrected;
        const details = applyUpdates(known, updates, now, messages.at(-1).content);
        // Another occasion starts clean: the last one's cake and flowers do not come along
        if (newOccasion(messages.at(-1).content, known.eventType, details.eventType)) {
          details.services = (details.services || []).filter((slug) => request.services.includes(slug) || (named.includes(slug) && !known.services?.includes(slug)));
          if (!updates.date) delete details.date;
        }
        rejected = { details, updates };
        const reply = tidyReply(output.reply, updates.addServices);
        // The user's budget may have been said in words ("ألف ونص"), so it counts as theirs
        const theirs = details.budget ? [...messages, { role: "user", content: String(details.budget) }] : messages;
        // "فikiranك": two alphabets inside one word is a garbled reply
        if (/[\u0621-\u063F\u0641-\u064A][a-z]|[a-z][\u0621-\u063F\u0641-\u064A]/i.test(reply)) return false;
        // Models drift into Arabic on an English conversation
        if (english && (mostlyArabic(reply) || (!isArabic(messages.at(-1).content) && isArabic(reply)))) return false;
        // A run of English in an Arabic conversation is the model's own notes
        if (isArabic(messages.at(-1).content) && /(?:\b[a-z]{2,}\b[\s,.?'()-]+){5,}/i.test(reply)) return false;
        if (deniesWhatExists(reply)) return false;
        // "٢٥ شب" answered as the 25th of February
        if (headCount && /شباط|february/i.test(reply)) return false;
        // "3000 ضيف" when 3000 is the money
        if (details.budget && details.budget !== details.guests && new RegExp(`(?<![0-9])${details.budget}\\s*(?:ضيف|معزوم|معازيم|شخص|guests|people)`).test(reply)) return false;
        if (claimsBooking(reply, bookings)) {
          claimed = true;
          return false;
        }
        if (inventsPrice(reply, theirs)) {
          unpriced = true;
          return false;
        }
        accepted = { reply, details, updates };
        return true;
      },
    }
  );
  if (!result) return null;
  if (accepted) return accepted;
  const fallback = claimed ? NO_BOOKING : unpriced ? NO_PRICES : TRY_AGAIN;
  return { details: known, ...rejected, reply: fallback[replyIn], failed: fallback === TRY_AGAIN };
}

// Questions with one true answer, whatever was said before
async function plainAnswer(message, lang, known) {
  const alone = !readRequest(message).services.length;
  const said =
    (asksFuneral(message) && NO_FUNERALS[lang]) ||
    recall(message, known, lang) ||
    (asksServings(message) && SERVINGS_UNKNOWN[lang]) ||
    (asksCommission(message) && COMMISSION_ANSWER[lang]) ||
    (asksPayment(message) && alone && PAYMENT_ANSWER[lang]) ||
    (asksVenueRules(message) && VENUE_RULES_ANSWER[lang]) ||
    (asksPriceGuarantee(message) && PRICES_APPROXIMATE[lang]) ||
    (asksDeposit(message) && DEPOSIT_TERMS[lang]) ||
    (halfPerson(message) && WHOLE_PEOPLE[lang]) ||
    (asksEntertainer(message) && NO_ENTERTAINERS[lang]) ||
    (noMoney(message) && nothingFree(await lowestPrice(), lang));
  return said ? { said, suggestions: [] } : null;
}

async function lowestPrice() {
  const { _min } = await prisma.listing.aggregate({ where: { ...PUBLIC_LISTING_WHERE, pricingType: { not: "PER_PERSON" } }, _min: { priceAmount: true } });
  return Number(_min.priceAmount || 0);
}

async function reply(userId, { message, language, picks }) {
  const picked = fromPicks(picks);
  const [earlier, saved, bookings] = await Promise.all([
    recentMessages(userId, MAX_MESSAGES - 1),
    savedDetails(userId),
    bookingsOf(userId),
  ]);
  // "300" has no language of its own: go on in the one the user has been writing
  language = spokenLanguage(earlier, language);
  // Recorded before the model is asked, so its memory line already has them
  const known = picks ? applyUpdates(saved, picked) : saved;
  // With a request on file, "move the date to Thursday" is about that request too
  const onFile = bookings.some((b) => b.status === "PENDING" || b.status === "ACCEPTED");
  // Said by the server alone: a model has claimed a change, a date or a certainty here
  const lang = languageOf(message, language);
  const wrongDate = !picks && impossibleDate(message);
  const change = !picks && (asksToChange(message) || (onFile && (asksNewDate(message) || asksCancelIt(message))));
  const fixed = change
    ? { said: CHANGE_BOOKING[lang], suggestions: statusGroups(bookings, lang) }
    : wrongDate
      ? { said: BAD_DATE[wrongDate][lang], suggestions: [] }
      : !picks && !onFile && asksCancelIt(message)
        ? { said: NOTHING_TO_CANCEL[lang], suggestions: statusGroups(bookings, lang) }
      : !picks && bookings.length && asksAnswered(message)
        ? { said: latest(bookings[0], lang), suggestions: statusGroups(bookings, lang) }
        : picks ? null : await plainAnswer(message, lang, known);
  if (fixed) {
    const now = Date.now();
    await prisma.chatMessage.createMany({
      data: [
        { userId, role: "USER", content: message, createdAt: new Date(now) },
        { userId, role: "ASSISTANT", content: fixed.said, suggestions: fixed.suggestions, createdAt: new Date(now + 1) },
      ],
    });
    return { reply: fixed.said, mode: "live", details: known, suggestions: fixed.suggestions };
  }
  const result = await answer([...earlier, { role: "user", content: message }], language, known, bookings, picked);
  const status = !picks && !readRequest(message).services.length && asksStatus(message);
  // Saved only with its answer: a failed message can be sent again without repeating it
  if (!result) {
    if (status) {
      const lang = languageOf(message, language);
      const suggestions = statusGroups(bookings, lang);
      return { reply: suggestions.length ? latest(bookings[0], lang) : NO_REQUESTS[lang], mode: "live", details: known, suggestions };
    }
    // The listings asked for do not depend on a model
    const request = readRequest(message);
    const wanted = picks ? picked : request.services.length ? { addServices: request.services } : {};
    // Numbers and the occasion said plainly are kept even when no model could read them
    const foreign = foreignBudget(message);
    const facts = picks ? {} : { ...plainFacts(message), ...(foreign && { budget: foreign.jod }) };
    const details = applyUpdates(known, { ...facts, ...wanted }, new Date(), message);
    const starter = starterFor(wanted, details, Boolean(picks));
    if (starter) details.services = starter;
    const { groups: suggestions } = await listingsFor(wanted, { ...request, all: Boolean(picks || starter) }, details, message, languageOf(message, language));
    // Tapped choices are facts, not guesses: keep them for the next message
    if (picks || Object.keys(facts).length) await saveDetails(userId, details);
    return { reply: null, mode: "unavailable", details: picks || Object.keys(facts).length ? details : known, suggestions };
  }
  const { reply: text, details, updates, failed } = result;
  const replyIn = languageOf(message, language);
  const starter = starterFor(updates || {}, details, Boolean(picks));
  if (starter) details.services = starter;
  const dropped = Boolean(updates?.removeServices?.length && !updates.addServices?.length && details.services?.length);
  const changed = Boolean(readCorrection(message) && known.eventType && known.eventType !== details.eventType && EVENT_NAMES[details.eventType]);
  const total = !status && !readRequest(message).services.length && details.services?.length > 0 && asksTotal(message);
  const cheapest = !status && !readRequest(message).services.length && details.services?.length > 1 && asksCheaper(message);
  // "Show me others": leave out what this conversation has already put on cards
  const others = !status && asksOthers(message);
  const seen = others ? new Set(earlier.flatMap((m) => m.suggestions || []).flatMap((g) => g.listings.map((l) => l.id))) : undefined;
  const everything = others && !readRequest(message).services.length && details.services?.length > 0;
  const request = { ...readRequest(message), cheapest, seen, all: Boolean(picks || starter || dropped || total || cheapest || everything || (changed && details.services?.length)) };
  let { named, groups: suggestions } = status
    ? { named: false, groups: statusGroups(bookings, replyIn) }
    : await listingsFor({ ...updates, ...(starter && { addServices: starter }) }, request, details, message, mostlyArabic(text) ? "ar" : replyIn === "ar" ? "ar" : "en", earlier.filter((m) => m.role === "user").map((m) => m.content));
  // "How much?", "where are they?" once the services are known: show the plan again, do not ask which
  if (!status && !named && !suggestions.length && details.services?.length && (followsUpPlan(message) || askForService(text) !== text)) {
    const cardsIn = mostlyArabic(text) || replyIn === "ar" ? "ar" : "en";
    ({ groups: suggestions } = await listingsFor({}, { ...request, all: true }, details, message, cardsIn, []));
  }
  const empty = !status && suggestions.length && suggestions.every((group) => !group.listings.length);
  // About a listing named by the user the model can only guess: the facts under the reply answer
  const written = named ? introFor(message, replyIn) : empty ? dropPointer(text) : suggestions.length ? text : askForService(text);
  // A tapped plan, or a model that recites the list again, gets the short line
  const recited = picks || text.length > 220 || /\n\s*[-•*\d]/.test(text);
  const planned = !named && suggestions.length > 2 && !empty && recited ? PLAN_INTRO[replyIn] : written;
  let said = status ? (bookings.length ? latest(bookings[0], replyIn) : NO_REQUESTS[replyIn]) : planned;
  const summed = total && !named && totalAnswer(suggestions, details, replyIn);
  const lowest = cheapest && !named && suggestions.length > 1 && cheapestAnswer(suggestions, replyIn, details.budget);
  // The cards changed: the model tends to send people elsewhere instead of pointing at them
  if (others && !named && !empty && suggestions.length) said = replyIn === "ar" ? "هاي خيارات تانية تحت." : "Here are some other options below.";
  const howToBook = replyIn === "ar" && !named && !status && !readRequest(message).services.length && suggestions.length > 0 && !empty && asksToBook(message);
  // Only when dropping a service is all the message did
  const onlyDropped = replyIn === "ar" && dropped && !named && suggestions.length > 0 && !empty && Object.keys(updates).every((key) => key === "removeServices");
  if (howToBook) said = HOW_TO_BOOK;
  else if (onlyDropped) said = removedLine(updates.removeServices.map((slug) => SERVICE_NAMES[slug]));
  else if (summed || lowest) said = summed || lowest;
  else if (!status && !named && asksTotal(message) && cateringTotal(suggestions, details, replyIn)) said = cateringTotal(suggestions, details, replyIn);
  else if (asksTotal(message) && !details.eventType && !details.services?.length) {
    said = replyIn === "ar" ? "لسا ما في خطة أجمعها. شو المناسبة؟" : "There is no plan to add up yet. What is the occasion?";
  }
  else if (changed && !named) said = occasionChanged(details, replyIn, suggestions.length > 0 && !empty);
  // The reply must match what is under it: nothing yet, or a plan that does not fit
  else if (!status && !named) {
    const honest = suggestions.length
      ? planProblem(suggestions, details, replyIn)
      : await nothingShown({ reply: said, message, updates: updates || {}, details, language: replyIn, failed });
    if (honest) said = suggestions.length > 1 ? `${PLAN_INTRO[replyIn]}\n${honest}` : honest;
    // "Try again" above the cards that did come would be wrong
    else if (failed && suggestions.length && !empty) said = PLAN_INTRO[replyIn];
    // "Want to see a suggestion?" above the suggestion itself
    else if (suggestions.some((g) => g.listings.length) && (offersWhatIsShown(said) || namesUnshown(said, suggestions, updates?.removeServices))) {
      said = suggestions.length > 1 ? PLAN_INTRO[replyIn] : SHOWN_BELOW[replyIn];
    }
  }
  // Money given in another currency: the conversion is the server's, never the model's
  const foreign = !status && foreignBudget(message);
  if (foreign) said = `${converted(foreign, replyIn)}\n${suggestions.length && !empty ? PLAN_INTRO[replyIn] : await nothingShown({ reply: "", message, updates: updates || {}, details, language: replyIn, failed: true })}`;
  else if (!status && !named && suggestions.length && !empty && asksNear(message)) said = NOT_BY_DISTANCE[replyIn];
  // A first plan that just appeared is said, not only shown
  if (replyIn === "ar" && starter && !named && suggestions.length && !empty && !/تحت|خطه|خطة|اقتراح/.test(said)) {
    said = `${said}\nوهاي خطة أولية تحت، بدّل فيها اللي بدك ياه.`;
  }
  const now = Date.now();
  await prisma.$transaction([
    prisma.chatMessage.createMany({
      data: [
        { userId, role: "USER", content: message, createdAt: new Date(now) },
        { userId, role: "ASSISTANT", content: said, updates, suggestions, createdAt: new Date(now + 1) },
      ],
    }),
    saveDetails(userId, details),
  ]);
  return { reply: said, mode: "live", details, suggestions };
}

module.exports = { history, clear, reply, noteBooking, NO_PRICES };
