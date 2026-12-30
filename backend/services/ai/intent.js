// What the message asks for, read from its own words. A free model sometimes records
// nothing, and the cards with their booking button must not depend on that.
const { fold } = require("./details");

// Arabic words allow the usual attached letters: و، ف، ب، ل، ال، لل، هال، ع
const ar = (words) => `(?:^|[^\\u0621-\\u064A])[وف]?(?:[بلكع]|هال|عال|بال|لل)?(?:ال)?(?:${words})(?![\\u0621-\\u064A])`;
const en = (words) => `\\b(?:${words})\\b`;

// Matched after fold(): no hamza forms, ة is ه
const SERVICE_WORDS = {
  venues: [ar("قاعه|قاعات|صاله|صالات"), en("halls?|venues?")],
  videography: [ar("فيديو"), en("videos?|videograph\\w*")],
  photography: [ar("(?:تصوير|مصور|مصورين|مصوره|يصور|يصورنا)(?! (?:ال)?فيديو)"), en("photo\\w*|musawer|taswir|tasweer")],
  catering: [ar("ضيافه|اكل|بوفيه|غدا|غداء|مناسف|منسف"), en("catering|buffet|food")],
  "cakes-sweets": [ar("كيك|كيكه|جاتو|حلويات|كنافه"), en("cakes?|sweets")],
  flowers: [ar("ورد|ورود|زهور"), en("flowers?")],
  "djs-music": [ar("دي ?جي|ديجيه|موسيقي|فرقه|زفه"), en("dj|music")],
  decor: [ar("ديكور|كوشه|تزيين|زينه|يزين(?= (?:ال|لل|ل)?(?:قاعه|صاله))|تزين(?= (?:ال|لل|ل)?(?:قاعه|صاله))"), en("decor\\w*")],
  dresses: [ar("فستان|فساتين|بدله عروس|بدله العروس"), en("dress\\w*")],
  menswear: [ar("بدله(?! (?:ال)?عروس)|بدلات"), en("suits?")],
  "beauty-makeup": [ar("ميكب|ميك اب|مكياج|تجميل|صالون|كوافير(?:ه)?|حلاق(?:ه)?|بيزين|تزين(?! (?:ال|لل|ل)?(?:قاعه|صاله))"), en("makeup|beauty|salon|coiffeur|hairdresser|barber")],
  invitations: [ar("دعوات|كروت"), en("invitations?")],
  transportation: [ar("سياره|سيارات|باص|باصات|مواصلات"), en("cars?|bus|transport\\w*")],
  studios: [ar("استوديو"), en("studios?")],
  planners: [ar("منظم|منظمه"), en("planners?")],
};
const PATTERNS = Object.entries(SERVICE_WORDS).map(([slug, [arabic, english]]) => [slug, new RegExp(`${arabic}|${english}`)]);

// Dropped or already arranged, said right before the service ("بدون ورد") or right after it
// ("التصوير عنا"): the model decides what those mean. The same words elsewhere drop nothing.
const DROP_BEFORE = new RegExp(
  `(?:${ar("بطلت|بطلنا|شيل|شيلو|بدون|بلاش|الغي|الغينا|لغينا|بلا|شيلي|الغيلي|(?<!ما )(?:حجزت|حجزنا|عنا|عندنا)")}|(?:مش|ما) (?:بدي|بدنا|لازم)|ما (?:في )?(?:داعي|لزوم)|مش (?:محتاج(?:ه|ين)?|ضروري)|ما (?:بلزمنا|بلزمني|عاد بدي|عاد بدنا)|بدون لا|(?:بدون|بلا|ما بدنا|ما بدي)[^.!؟?،,]* ولا|(?:don.?t|do not) (?:need|want)|${en("no|without|cancel|remove")})(?: (?:بدي|بدنا|the|a|an))?\\s*$`
);
const DROP_AFTER = /^\s*(?:(?:عنا|عندنا)(?=\s*(?:$|[،,.!؟?]| و| بس))|مش (?:لازم|لازمه|بدنا|بدي)(?![\u0621-\u064A])|مش ضروري(?=\s*(?:$|[،,.!؟?]|هلا|هسا)))/;

const wanted = (text, pattern) =>
  [...text.matchAll(new RegExp(pattern, "g"))].some(
    (match) => !DROP_BEFORE.test(text.slice(0, match.index)) && !DROP_AFTER.test(text.slice(match.index + match[0].length))
  );
const SHOW = new RegExp(`${ar("فرجيني|فرجينا|ورجيني|اعرض|اعرضلي|احجز|احجزلي|احجزلنا|ازرار|زر|ارخص|غيرها|غيرهم|خيارات|المجموع|بيطلع كله")}|${en("show|book|cheaper|cheapest|options|total")}`);

// The customer's own occasion, said with "my" or "our" ("خطوبتي قربت"). Used only when no
// occasion is known yet and the model recorded none, so a question about halls stays a question.
const EVENT_WORDS = [
  ["engagement", new RegExp(`${ar("خطوبت(?:ي|نا)")}|${en("(?:my|our) engagement")}`)],
  ["wedding", new RegExp(`${ar("عرس(?:ي|نا)|زفاف(?:ي|نا)")}|${en("(?:my|our) wedding")}`)],
  ["graduation", new RegExp(`${ar("تخرج(?:ي|نا)")}|${en("(?:my|our) graduation")}`)],
  ["birthday", new RegExp(`${ar("عيد ميلادي|عيد ميلادنا")}|${en("(?:my|our) birthday")}`)],
];

/** The one occasion the message names, or null when there is none or more than one. */
function readEvent(message) {
  const text = fold(message);
  const found = EVENT_WORDS.filter(([, pattern]) => pattern.test(text));
  return found.length === 1 ? found[0][0] : null;
}

// "What happened with my booking?": the user's own requests, asked about rather than changed
const MY_REQUESTS = new RegExp(`${ar("حجزي|حجوزاتي|حجوزاتنا|طلبي|طلباتي|طلب الحجز|طلبات الحجز")}|${en("my (?:bookings?|booking requests?|requests?|reservations?)")}`);
const ASKS_STATUS = new RegExp(`${ar("شو|وين|كيف|حاله|وضع|صار|وصل|انقبل|انقبلت|انرفض|انرفضت|وافق|وافقو|وافقوا|ردو|ردوا|فرجيني|ورجيني|اعرض")}|${en("what|where|status|accepted|declined|show|news|update|reply")}`);
const CHANGES = new RegExp(`${ar("الغي|الغيلي|الغاء|كنسل|غير|عدل|بدل")}|${en("cancel|change|edit")}`);

function asksStatus(message) {
  const text = fold(message);
  return MY_REQUESTS.test(text) && ASKS_STATUS.test(text) && !CHANGES.test(text);
}

/** @returns {{services: string[], show: boolean}} */
function readRequest(message) {
  const text = fold(message);
  return {
    services: PATTERNS.filter(([, pattern]) => wanted(text, pattern)).map(([slug]) => slug),
    show: SHOW.test(text),
  };
}

module.exports = { readRequest, readEvent, asksStatus };
