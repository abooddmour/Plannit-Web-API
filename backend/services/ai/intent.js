// What the message asks for, read from its own words. A free model sometimes records
// nothing, and the cards with their booking button must not depend on that.
const { fold } = require("./details");

// Arabic words allow the usual attached letters: و، ف، ب، ل، ال، لل، هال، ع
const ar = (words) => `(?:^|[^\\u0621-\\u064A])[وف]?(?:[بلكع]|هال|عال|بال|لل)?(?:ال)?(?:${words})(?![\\u0621-\\u064A])`;
const en = (words) => `\\b(?:${words})\\b`;

// Matched after fold(): no hamza forms, ة is ه
const SERVICE_WORDS = {
  venues: [ar("قاعه|قاعات|صاله|صالات"), en("halls?|venues?|(?:place|somewhere) (?:for|to (?:hold|host|have|throw))")],
  videography: [ar("فيديو"), en("videos?|videograph\\w*|film(?:ing)? (?:it|the (?:wedding|party|event))")],
  photography: [ar("(?:تصوير|مصور|مصورين|مصوره|يصور|يصورنا)(?! (?:ال)?فيديو)"), en("photo(?! ?studio)\\w*|musawer|taswir|tasweer")],
  catering: [ar("ضيافه|اكل|بوفيه|غدا|غداء|مناسف|منسف|توكل|تاكل|ياكلو|ياكلوا|نطعمي"), en("catering|caterers?|buffet|food|lunch|dinner|mansaf")],
  "cakes-sweets": [ar("كيك|كيكه|جاتو|حلويات|كنافه"), en("cakes?|sweets|desserts?|knafeh|kunafa|baklava")],
  flowers: [ar("ورد|ورود|زهور"), en("flowers?|bouquets?|florist")],
  "djs-music": [ar("دي ?جي|ديجيه|موسيقي|فرقه|زفه"), en("dj|music|band|zaff?[ae]h?|dabke|drummers?")],
  decor: [ar("ديكور|كوشه|تزيين|زينه|يزين(?= (?:ال|لل|ل)?(?:قاعه|صاله))|تزين(?= (?:ال|لل|ل)?(?:قاعه|صاله))"), en("decor\\w*|kosha|stage")],
  dresses: [ar("فستان|فساتين|بدله عروس|بدله العروس"), en("dress\\w*|gowns?")],
  menswear: [ar("بدله(?! (?:ال)?عروس)|بدلات"), en("suits?|tux(?:edos?)?")],
  "beauty-makeup": [ar("ميكب|ميك اب|مكياج|تجميل|صالون|كوافير(?:ه)?|حلاق(?:ه)?|بيزين|تزين(?! (?:ال|لل|ل)?(?:قاعه|صاله))"), en("make[- ]?up|beauty|salon|coiffeur|hair ?dresser|hair ?stylist|hair|barber")],
  invitations: [ar("دعوات|كروت"), en("invitations?|invites")],
  transportation: [ar("سياره|سيارات|باص|باصات|مواصلات"), en("cars?|bus(?:es)?|vans?|limos?|limousine|transport\\w*")],
  studios: [ar("استوديو"), en("studios?")],
  planners: [ar("منظم|منظمه|منسق|منسقه|ينظملنا|ينظملي|تنظيم كامل"), en("planners?|organi[sz]ers?")],
};
const PATTERNS = Object.entries(SERVICE_WORDS).map(([slug, [arabic, english]]) => [slug, new RegExp(`${arabic}|${english}`)]);

// Dropped or already arranged, said right before the service ("بدون ورد") or right after it
// ("التصوير عنا"): the model decides what those mean. The same words elsewhere drop nothing.
const DROP_BEFORE = new RegExp(
  `(?:${ar("بطلت|بطلنا|انسي|طنش|طنشي|استغنينا عن|شيل|شيلو|بدون|بلاش|الغي|الغينا|لغينا|بلا|شيلي|الغيلي|(?<!ما )(?:حجزت|حجزنا|عنا|عندنا)")}|(?:مش|ما) (?:بدي|بدنا|لازم)|ما (?:في )?(?:داعي|لزوم)|مش (?:محتاج(?:ه|ين)?|ضروري)|ما (?:بلزمنا|بلزمني|عاد بدي|عاد بدنا)|بدون لا|(?:بدون|بلا|ما بدنا|ما بدي)[^.!؟?،,]* ولا|(?:don.?t|do not) (?:need|want)|${en("no|not|without|cancel|remove|skip|drop|forget(?: about)?|take out|leave out|no need (?:for|of)|already (?:have|got|booked|arranged|found)")})(?: (?:بدي|بدنا|the|a|an|any|our|my))*\\s*$`
);
const DROP_AFTER = /^\s*(?:(?:عنا|عندنا)(?=\s*(?:$|[،,.!؟?]| و| بس))|مش (?:لازم|لازمه|بدنا|بدي)(?![\u0621-\u064A])|مش ضروري(?=\s*(?:$|[،,.!؟?]|هلا|هسا))|(?:is |are )?(?:not needed|already (?:booked|sorted|covered|arranged|done))\b|(?:is|are) (?:covered|sorted|taken care of)\b)/;

const wanted = (text, pattern) =>
  [...text.matchAll(new RegExp(pattern, "g"))].some(
    (match) => !DROP_BEFORE.test(text.slice(0, match.index)) && !DROP_AFTER.test(text.slice(match.index + match[0].length))
  );
const SHOW = new RegExp(`${ar("فرجيني|فرجينا|ورجيني|اعرض|اعرضلي|احجز|احجزلي|احجزلنا|ازرار|زر|ارخص|غيرها|غيرهم|خيارات|المجموع|بيطلع كله")}|${en("show|book|cheaper|cheapest|less expensive|lower price|more affordable|options|total|altogether")}`);

// The customer's own occasion, said with "my" or "our" ("خطوبتي قربت"). Used only when no
// occasion is known yet and the model recorded none, so a question about halls stays a question.
const EVENT_WORDS = [
  ["engagement", new RegExp(`${ar("خطوبت(?:ي|نا)|خطبت(?:ي|نا)")}|${en("(?:my|our) engagement")}`)],
  ["wedding", new RegExp(`${ar("عرس(?:ي|نا)|زفاف(?:ي|نا)")}|${en("(?:my|our) wedding")}`)],
  ["graduation", new RegExp(`${ar("تخرج(?:ي|نا)")}|${en("(?:my|our) graduation")}`)],
  ["birthday", new RegExp(`${ar("عيد ميلادي|عيد ميلادنا")}|${en("(?:my|our) birthday")}`)],
  ["katb_kitab", new RegExp(ar("كتب كتاب(?:ي|نا)"))],
];

// "بدي اعمل خطوبة", "بدنا نرتب لعرس", "i want a wedding": said right after wanting or having one
const ARABIC_PLANNED = {
  "عرس": "wedding", "خطوبه": "engagement", "حفله تخرج": "graduation", "عيد ميلاد": "birthday",
  "كتب كتاب": "katb_kitab", "كتب الكتاب": "katb_kitab", "جاهه": "jaha", "حنا": "henna", "سهره": "sahra",
};
const WANTS = "بدي|بدنا|عندي|عندنا|حابب|حابه|حابين|ناوي|ناويه|ناويين";
const ARRANGES = "(?:ا|ن)(?:عمل|رتب|سوي|جهز|حضر|نظم|خطط)";
const PLANS = new RegExp(`(?:^|[\\s،,.!])(?:${WANTS}) (?:(?:${ARRANGES}) (?:ل|لل)?)?(${Object.keys(ARABIC_PLANNED).join("|")})(?![\\u0621-\\u064A])|\\b(?:i want|i am planning|i'?m planning|we are planning|planning|we have|i have)(?: to (?:plan|have|do))? (?:a|an|my|our) (wedding|engagement|graduation|birthday)\\b`);
// "we're getting engaged", "I'm throwing a birthday party": the occasion as English puts it
const ARRANGING = "(?:(?:i|we)(?:'m| am| are|'re)? (?:planning|organi[sz]ing|throwing|arranging|having)|(?:i |we )?(?:want to|wanna|would like to) (?:plan|organi[sz]e|throw|have|do)|help me (?:plan|organi[sz]e|arrange))";
const SAID_IN_ENGLISH = [
  ["engagement", new RegExp(`\\bgetting engaged\\b|\\b${ARRANGING} (?:a|an|my|our|his|her) engagement\\b`)],
  ["wedding", new RegExp(`\\bgetting married\\b|\\b${ARRANGING} (?:a|an|my|our|his|her) wedding\\b`)],
  ["graduation", new RegExp(`\\b(?:i'?m|i am|we'?re|we are) graduating\\b|\\b${ARRANGING} (?:a|an|my|our|his|her) graduation\\b`)],
  ["birthday", new RegExp(`\\b(?:my|our) (?:son|daughter|kid|child) (?:turns|is turning) \\d|\\b${ARRANGING} (?:a|an|my|our|his|her) birthday\\b`)],
];

/** The one occasion the message names, or null when there is none or more than one. */
function readEvent(message) {
  const text = fold(message);
  const plan = PLANS.exec(text);
  if (plan) return ARABIC_PLANNED[plan[1]] || plan[2];
  const said = SAID_IN_ENGLISH.find(([, pattern]) => pattern.test(text));
  if (said) return said[0];
  const found = EVENT_WORDS.filter(([, pattern]) => pattern.test(text));
  return found.length === 1 ? found[0][0] : null;
}

// "لا خطوبة", "بطلنا، بدنا عرس": the same event corrected, so its services stay
const CHANGED_MIND = /(^|[\s،,.])(لا|مش|قصدي|غلط|بطلنا|بطلت|بل|عفوا|غيرنا|غيرت)(?=$|[\s،,.])|\b(no|not|sorry|actually|meant|instead|changed)\b/;
const OCCASION_SAID = {
  wedding: /عرس|زفاف|\bwedding\b/, engagement: /خطوب|خطبه|\bengagement\b|\bengaged\b/, graduation: /تخرج|\bgraduat/,
  birthday: /عيد ميلاد|\bbirthday\b/, jaha: /جاهه|\bjaha\b/, henna: /حنا(?![\u0621-\u064A])|حناء|\bhenna\b/, katb_kitab: /كتب (?:ال)?كتاب|\bkatb\b/,
};
// A baby party goes by either name
OCCASION_SAID.baby_shower = OCCASION_SAID.newborn = /مولود|\bnewborn\b|\bbaby\b/;
// "وكمان حنا" adds a night to the same plan
const ADDS = /كمان|برضو|برضه|\b(?:also|too|as well)\b/;
/** Another occasion, named outright: not a correction of the one in hand. */
function newOccasion(message, before, after) {
  const text = fold(message).toLowerCase();
  return Boolean(before && before !== after && OCCASION_SAID[after]?.test(text) && !OCCASION_SAID[before]?.test(text) && !CHANGED_MIND.test(text) && !ADDS.test(text));
}

// "What happened with my booking?": the user's own requests, asked about rather than changed
const MY_REQUESTS = new RegExp(`${ar("حجزي|حجوزاتي|حجوزاتنا|طلبي|طلباتي|طلب الحجز|طلبات الحجز")}|${en("my (?:bookings?|booking requests?|requests?|reservations?)")}`);
// "Did they accept?", "has the hall replied?": the same question without the word booking
const THEY_ANSWERED = /\b(?:did|has|have) (?:they|he|she|the (?:hall|venue|provider|vendor|owner|photographer|salon))(?: \w+)? (?:accept|accepted|reply|replied|answer|answered|respond|responded|confirm|confirmed)\b/;
const ASKS_STATUS = new RegExp(`${ar("شو|وين|كيف|حاله|وضع|صار|وصل|انقبل|انقبلت|انرفض|انرفضت|وافق|وافقو|وافقوا|ردو|ردوا|فرجيني|ورجيني|اعرض")}|${en("what|where|status|accept|accepted|confirmed|declined|show|news|update|reply")}`);
const CHANGES = new RegExp(`${ar("الغي|الغيلي|الغاء|كنسل|غير|عدل|بدل")}|${en("cancel|change|edit")}`);

function asksStatus(message) {
  const text = fold(message);
  return (THEY_ANSWERED.test(text) || (MY_REQUESTS.test(text) && ASKS_STATUS.test(text))) && !CHANGES.test(text);
}

// "لا خطوبة", "مش عرس، خطوبة", "no, a birthday": the occasion alone, naming or correcting it
const OCCASION = { "خطوبه": "engagement", "عرس": "wedding", "زفاف": "wedding", "تخرج": "graduation", "عيد ميلاد": "birthday", "كتب كتاب": "katb_kitab", "كتب الكتاب": "katb_kitab", "جاهه": "jaha", "حنا": "henna", "سهره": "sahra", engagement: "engagement", wedding: "wedding", graduation: "graduation", birthday: "birthday" };
const NAMES = Object.keys(OCCASION).join("|");
const CORRECTION = new RegExp(`^\\s*(?:(?:لا|بل|قصدي|يعني|خليها|غلط|no|sorry|actually|i mean|i meant|change (?:it|that) to|make (?:it|that)|it is|it'?s|مش (?:${NAMES})|not an? (?:${NAMES}))[\\s,،.]+)+(?:(?:هي|هو|a|an|my)\\s+)?(?:ال)?(${NAMES})(?: party)?(?: instead)?(?:[\\s,،]*(?:not|مش)(?: (?:a|an|the))? (?:ال)?(?:${NAMES})(?: party)?)?\\s*[.!]*\\s*$`);

/** The occasion a short correction names, or null. */
function readCorrection(message) {
  const found = CORRECTION.exec(fold(message));
  return found ? OCCASION[found[1]] : null;
}

const ASKS_TOTAL = new RegExp(`${ar("المجموع|مجموعهم|مجموعها|الحسبه|(?:قديش|كم) (?:بيطلع|بطلع|بتطلع|بيطلعو|التكلفه|بتكلف|صار المبلغ|الحساب)")}|${en("total|altogether|overall (?:cost|price)|adds? up|how much (?:is |will |would |does )?(?:it|all|everything|this|the plan)(?: all)?(?: be| cost| come to)?")}`);
// "المجموعع": a held key still asks for the total
const asksTotal = (message) => {
  const text = fold(message);
  return ASKS_TOTAL.test(text) || ASKS_TOTAL.test(text.replace(/([\u0621-\u064A])\1+/g, "$1"));
};

// "احجزلي ياها": the customer asks the assistant to do the booking
const ASKS_TO_BOOK = new RegExp(ar("احجزلي|احجزلنا|احجزها|احجزه|احجزهم|احجز ?لي|احجز ?لنا"));
const asksToBook = (message) => ASKS_TO_BOOK.test(fold(message));

// "بكفيني قاعة وكيك", "just the hall and a cake": the plan is these services and no others
const ONLY_BEFORE = new RegExp(`${ar("بكفيني|بكفينا|بيكفيني|بيكفينا|يكفيني|(?:بدي|بدنا) بس|بس (?:بدي|بدنا)")}|\\b(?:just|only)\\b`, "g");
const ONLY_AFTER = /(?:\bonly|(?:^| )فقط)\s*[.!]*$/;
const MORE_TOO = /\b(?:also|too|as well)\b|كمان|ايضا/;
const namesServiceAt = (text) =>
  PATTERNS.some(([, pattern]) => {
    const found = pattern.exec(text);
    return found && /^\s*(?:(?:need|want|a|an|the|some|for)\s+)*$/.test(text.slice(0, found.index));
  });
const saysOnly = (text) =>
  !MORE_TOO.test(text) && (ONLY_AFTER.test(text) || [...text.matchAll(ONLY_BEFORE)].some((m) => namesServiceAt(text.slice(m.index + m[0].length))));

// "فرجيني غيرهم", "show me other ones": the same search without what was already shown
const OTHERS = new RegExp(`${ar("غيرهم|غيرهن|غيرن|غيرها|غير هدول|(?:خيارات|اشياء|محلات) (?:تانيه|ثانيه)")}|${en("other (?:ones|options|choices|places|halls|venues)|others|(?:something|someone|anything) else|more options|different (?:ones|options)")}`);
const asksOthers = (message) => OTHERS.test(fold(message));

/** @returns {{services: string[], show: boolean, only?: true}} */
function readRequest(message) {
  // "Did the hall reply?" asks about a request already sent: it names no service to show
  if (asksStatus(message)) return { services: [], show: false };
  const text = fold(message);
  const services = PATTERNS.filter(([, pattern]) => wanted(text, pattern)).map(([slug]) => slug);
  const show = SHOW.test(text) || OTHERS.test(text);
  return { services, show, ...(services.length && !show && saysOnly(text) && { only: true }) };
}

// "الغيلي الحجز", "can I change the booking date?": about a request already sent
const CANCEL = `${ar("الغي|الغيلي|الغيلنا|الغيه|الغيها|الغاء|بلغي|نلغي|الغو|كنسل|كنسلي|كنسلت|اكنسل")}.{0,20}?${ar("حجز|حجزي|حجزنا|حجوزاتي|طلب|طلبي|طلبنا")}`;
const CHANGE = `${ar("غير|غيرلي|اغير|نغير|عدل|عدلي|اعدل|نعدل|تعديل|تغيير|اجل|اجلي|ااجل|اوجل|ناجل|نوجل|تاجيل")}.{0,25}?${ar("حجز|حجزي|حجزنا|حجوزاتي")}`;
const ASKS_TO_CHANGE = new RegExp(
  `${CANCEL}|${CHANGE}|\\bcancel\\w*\\b.{0,30}?\\b(?:booking|reservation|request|appointment)\\b|\\b(?:change|edit|modify|reschedule|postpone|move)\\b.{0,30}?\\b(?:booking|reservation|appointment)\\b`
);
const asksToChange = (message) => ASKS_TO_CHANGE.test(fold(message));
// "غيرلي التاريخ للخميس", "move the date to Friday": only about a request when one is on file
const NEW_DATE = new RegExp(
  `${ar("خلي|خليه|خليها|خلينا|حط|غير|غيرلي|اغير|نغير|تغير|تغيرلي|عدل|عدلي|بدل|بدلي|اجل|اجلي|ااجل|ناجل|تاجيل|تغيير")}.{0,20}?${ar("تاريخ|تاريخي|موعد|موعدي")}|\\b(?:change|move|postpone|reschedule|edit)\\b.{0,20}?\\bdate\\b`
);
// The same ask with no word for "date": a verb of moving together with a day, a span of days or the booking
const WHEN = ar("يوم تاني|يوم ثاني|تاريخ تاني|تاريخ ثاني|سبت|احد|اثنين|تنين|ثلاثا|تلاتا|اربعا|خميس|جمعه|يومين|اسبوع|اسبوعين|حجز|حجزي|موعد|موعدي");
const SHIFT = ar("اجلها|اجله|ناجلها|ناجله|تاجلها|تاخر|تاخرلي|ناخر|اخرلي|اخرها|قدملي|نقدم|قدمها|عدلها|عدله|غيرها|بدلها|اغيره|نغيره|اغيرها|نغيرها");
const MOVE_IT = new RegExp(
  `${SHIFT}.{0,25}?${WHEN}|${WHEN}.{0,25}?${SHIFT}|${ar("موعد|موعدي")}.{0,10}?${ar("يصير")}` +
    `|\\b(?:make it|move (?:it|my|the)|push (?:it|my|the)|postpone|reschedule|bring (?:it|my|the)|delay|shift)\\b.{0,30}?\\b(?:booking|reservation|monday|tuesday|wednesday|thursday|friday|saturday|sunday|(?:a|one|two) (?:day|week)s?)\\b`
);
const asksNewDate = (message) => [NEW_DATE, MOVE_IT].some((pattern) => pattern.test(fold(message)));
// A short question about what the plan already holds: price, place, which is best
const FOLLOWS_UP = new RegExp(
  `${ar("كم|قديش|بكم|بكلف|بتكلف|السعر|الاسعار|اسعارهم|سعرهم|وين|مكانهم|احسن|تقييم|شو اعمل")}|\\b(?:how much|prices?|where|best|rated|what now)\\b`
);
const followsUpPlan = (message) => FOLLOWS_UP.test(fold(message));

module.exports = { newOccasion, readRequest, readEvent, asksStatus, readCorrection, asksTotal, asksToBook, asksOthers, asksToChange, asksNewDate, followsUpPlan };
