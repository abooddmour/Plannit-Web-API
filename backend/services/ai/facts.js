// What the server answers itself because models get it wrong: impossible dates,
// whether prices are certain, how a request was answered, and catering totals.
const { fold } = require("./details");
const { readRequest } = require("./intent");

const digits = (text) => text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) % 16));

// [month, its names after fold()]
const MONTHS = [
  [1, "كانون الثاني|كانون تاني|january|jan"], [2, "شباط|فبراير|february|feb"], [3, "اذار|مارس|march|mar"],
  [4, "نيسان|ابريل|april|apr"], [5, "ايار|مايو|may"], [6, "حزيران|يونيو|june|jun"], [7, "تموز|يوليو|july|jul"],
  [8, "اب|اغسطس|august|aug"], [9, "ايلول|سبتمبر|september|sep"], [10, "تشرين الاول|تشرين اول|october|oct"],
  [11, "تشرين الثاني|تشرين تاني|november|nov"], [12, "كانون الاول|كانون اول|december|dec"],
];
const LENGTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const END = "(?![\\u0621-\\u064Aa-z0-9/])";

// A date asked for, not a past event told about
const SETS_DATE = /(خلي|خليه|خليها|خليلي|حط|التاريخ|الموعد|عرسي|خطوبتي|حفلتي|\b(?:date|wedding|party|engagement|make it|set it)\b)/;

/** -> "no-such-day" | "past" | "too-far" | null */
function impossibleDate(message, now = new Date()) {
  const text = digits(fold(message)).toLowerCase();
  for (const [month, names] of MONTHS) {
    const found = new RegExp(`(?:^|[^0-9])([0-9]{1,2})(?:st|nd|rd|th)? (?:of )?(?:شهر )?(?:${names})${END}|\\b(?:${names}) ([0-9]{1,2})${END}`).exec(text);
    const day = Number(found?.[1] || found?.[2]);
    if (day > LENGTH[month - 1]) return "no-such-day";
  }
  const slash = /(?:^|[^0-9/])([0-9]{1,2})\/([0-9]{1,2})(?![0-9])/.exec(text);
  if (slash && Number(slash[2]) >= 1 && Number(slash[2]) <= 12 && Number(slash[1]) > LENGTH[slash[2] - 1]) return "no-such-day";
  if (/(مبارح|امبارح|\byesterday\b)/.test(text) && SETS_DATE.test(text)) return "past";
  const year = Number(/(?:سنه|عام|\byear\b|\bin\b)\s*(20[0-9]{2})(?![0-9])/.exec(text)?.[1]);
  if (year && year < now.getUTCFullYear()) return "past";
  return year > now.getUTCFullYear() + 3 ? "too-far" : null;
}

const BAD_DATE = {
  "no-such-day": { ar: "ما في يوم بهالتاريخ بالروزنامة. احكيلي التاريخ مرة تانية.", en: "That day is not on the calendar. Which date did you mean?" },
  past: { ar: "هاد تاريخ فات. احكيلي يوم من اليوم ولقدّام.", en: "That date has passed. Give me a day from today onwards." },
  "too-far": { ar: "هاد بعيد كتير، الحجز لحد ٣ سنين لقدّام. احكيلي تاريخ أقرب.", en: "That is too far ahead: requests go up to 3 years. Give me a nearer date." },
};

const GUARANTEE = /(السعر|الاسعار|هالسعر|هالاسعار|اسعاركم).{0,25}(مؤكد|موكد|مضمون|دقيق|حقيقي|رسمي|ثابت|نهائي)|بتضمن.{0,40}(السعر|سعر)|\bprices?\b.{0,20}\b(real|accurate|guaranteed|final|confirmed|exact|official)\b/;
const asksPriceGuarantee = (message) => GUARANTEE.test(fold(message).toLowerCase());
const PRICES_APPROXIMATE = {
  ar: "لأ، مش مؤكدة ١٠٠٪. معظم الأسعار على الموقع تقريبية ومكتوب جنبها «تقريبي»، فأكّد السعر مع المحل قبل ما تعتمد عليه.",
  en: "No, they are not certain. Most prices on the site are estimates and are marked \"approx.\", so confirm with the business before relying on one.",
};

const ANSWERED = /(انلغي|اتلغي|\bis (?:it|my \w+) cancell?ed\b|انرفض|انقبل|رفضوا|رفضو|قبلوا|قبلو|وافقوا|وافقو|(?:الحجز|حجزي|الطلب|طلبي) (?:تاكد|مؤكد|موكد|مقبول|مرفوض))|\b(?:was|is|has) (?:it|my \w+) (?:been )?(?:accepted|rejected|declined|confirmed)\b|\bdid they (?:accept|reject|decline|confirm)\b/;
const asksAnswered = (message) => message.length <= 60 && ANSWERED.test(fold(message).toLowerCase());

/** Catering is per person, so the cards differ: say the range instead of leaving it to a model. */
function cateringTotal(groups, details, language) {
  if (!details.guests || groups.length !== 1 || groups[0].category !== "catering") return null;
  const costs = groups[0].listings.map((l) => l.cost).filter(Boolean);
  if (!costs.length) return null;
  const [low, high] = [Math.min(...costs), Math.max(...costs)];
  return language === "ar"
    ? `لـ${details.guests} معزوم الضيافة بتطلع تقريباً من ${low} لـ${high} دينار، حسب المطعم اللي بتختاره.`
    : `For ${details.guests} guests catering comes to about ${low} to ${high} JOD, depending on the restaurant.`;
}

const DEPOSIT = /عربون|استرداد|بيرجع(?:وا|و)?(?:لي|لنا)? (?:المصاري|الفلوس|مصرياتي)|(?:سياسه|شروط) (?:ال)?(?:الغاء|استرجاع)|\b(?:deposit|refund\w*|cancellation (?:policy|fee|terms))\b/;
const asksDeposit = (message) => DEPOSIT.test(fold(message).toLowerCase());
const DEPOSIT_TERMS = {
  ar: "ما في دفع ولا عربون على الموقع. طلبك بتقدر تلغيه من «حجوزاتي» وهو معلّق أو مقبول. أما العربون واسترجاعه فبينك وبين المحل، اسأله قبل ما تدفع إشي.",
  en: "There is no payment or deposit on the site. You can cancel a pending or accepted request in My bookings. Deposits and refunds are between you and the business, so ask before you pay anything.",
};

const HALF = /(?:نص|نصف) (?:شخص|زلمه|واحد|معزوم)|(?:معازيم|معزوم|عدد)\S*(?: \S+)? سالب|\bhalf (?:a )?(?:person|guest)\b|\bnegative\b.{0,15}\b(?:guests?|people)\b/;
const halfPerson = (message) => HALF.test(fold(message).toLowerCase());
const WHOLE_PEOPLE = {
  ar: "عدد المعازيم لازم يكون رقم صحيح، واحد أو أكتر. قديش العدد؟",
  en: "The number of guests has to be a whole number, one or more. How many are coming?",
};

const NO_MONEY = /(?:صفر) (?:دينار|ليره)|(?:ميزانيتي|ميزانيتنا|الميزانيه|معي|معنا) (?:صفر|0)(?![0-9])|ما (?:معي|معنا) (?:ولا|اي) (?:قرش|دينار|ليره|شي|اشي|مصاري)|(?:^|[^0-9.])0 ?(?:دينار|jod|jd|dinars?)\b|\b(?:zero|no) (?:budget|money)\b/;
const noMoney = (message) => NO_MONEY.test(digits(fold(message)).toLowerCase());
const nothingFree = (lowest, language) =>
  language === "ar"
    ? `ما في خدمة مجانية على الموقع. أرخص إشي بيبدأ من حوالي ${lowest} دينار. قديش ممكن ترصد؟`
    : `Nothing on the site is free. The cheapest services start at about ${lowest} JOD. How much can you set aside?`;

const ENTERTAINER = /مهرج|بهلوان|ساحر|\b(?:clown|magician)s?\b/;
// Only when that is all the message asks for: anything else in it still needs an answer
const asksEntertainer = (message) => ENTERTAINER.test(fold(message).toLowerCase()) && !readRequest(message).services.length;
const NO_ENTERTAINERS = {
  ar: "ما في مهرجين ولا سحرة على الموقع. الموجود دي جي وفرق، ومنظمين حفلات ممكن تسألهم.",
  en: "There are no clowns or magicians on the site. There are DJs and bands, and event planners you can ask.",
};

// Opening hours, parking, cooling, outside food, separate halls: the listings do not record them
const VENUE_RULES = /(?:من|لاي) (?:اي )?ساعه|اي ساعه (?:بتسكر|بتفتح|بيسكر|بيفتح)|(?:بتسكر|بتفتح|بيسكرو?ا?) .{0,15}ساعه|موقف (?:ل)?(?:ال)?سيارات|(?:في|فيها|عندهم|عندكم) (?:موقف|مواقف|مصف)|تكييف|مكيف|(?:اكل|حلو|اشي) من برا|مختلط|منفصله? ولا|ولا منفصل|\b(?:what time|when)\b.{0,30}\b(?:close|open)s?\b|\b(?:opening|closing) (?:hours|time)\b|\bparking\b|\bair.?condition|\bown food\b|\boutside (?:food|catering)\b|\bmen and women\b|\bsegregat|\bmixed or separate\b/;
const asksVenueRules = (message) => {
  const text = fold(message).toLowerCase();
  return message.length <= 70 && !/[0-9]/.test(digits(text)) && /[?؟]/.test(message) && VENUE_RULES.test(text);
};
const VENUE_RULES_ANSWER = {
  ar: "هاي الشغلات بتختلف من قاعة لقاعة وأغلبها مش مسجّل عندنا. اقرأ وصف القاعة بصفحتها، واسألهم على رقمهم قبل ما تحجز.",
  en: "That differs from hall to hall and mostly is not recorded here. Read the hall's description on its page and ask them on their number before you book.",
};

const PAYMENT = /فاتوره|فواتير|(?:الدفع|ادفع|بدفع|تدفع|ندفع|احول|نحول|تحويل).{0,25}(?:بطاقه|فيزا|اونلاين|الكتروني|من خلالكم|عن طريقكم|بالتقسيط|كليك)|(?:احول|نحول|تحويل) (?:ال)?مبلغ|\binvoices?\b|\b(?:pay|payment)\b.{0,25}\b(?:card|online|visa|paypal|through you)\b/;
const asksPayment = (message) => message.length <= 90 && PAYMENT.test(fold(message).toLowerCase());
const PAYMENT_ANSWER = {
  ar: "ما في دفع ولا تحويل على الموقع، وما بنطلّع فواتير. الموقع بيبعت طلب الحجز بس، والدفع والفاتورة بتتفق عليهم مع المحل مباشرة.",
  en: "There is no payment on the site and it does not issue invoices. It only sends the booking request; arrange payment and any invoice with the business.",
};

const asksCommission = (message) => /عموله|\bcommission\b/.test(fold(message).toLowerCase());
const COMMISSION_ANSWER = {
  ar: "ما في دفع عبر الموقع، وما عندي معلومة عن عمولة على المزود. الزبون بيتفق معك وبيدفعلك مباشرة.",
  en: "No money goes through the site, and I have no information about a commission for providers. Customers agree and pay with you directly.",
};

const FUNERAL = /(?:^|[^\u0621-\u064A])[وف]?(?:ال|لل|ل|بال)?(?:عزا|عزاء|تعزيه)(?![\u0621-\u064A])|\bfunerals?\b|\bcondolences?\b|\bwake for\b/;
const asksFuneral = (message) => FUNERAL.test(fold(message).toLowerCase());
const NO_FUNERALS = {
  ar: "الله يرحمه وعظم الله أجركم. بلانيت معمول لمناسبات الفرح وما في عنا خدمات عزا. إذا بدكم أكل للمعزّين، اسألوا المطاعم اللي بقسم الضيافة على أرقامهم.",
  en: "I am sorry for your loss. PLANNIT is made for celebrations and has no funeral services. For food for your guests, you can ask the restaurants under catering.",
};

// Dinars per unit on 2 January 2027: the dollar is pegged, the euro moves
const RATES = [
  ["EUR", 0.75, "(?:يورو|euros?\\b|eur\\b|€)"],
  ["USD", 0.709, "(?:دولار\\w*|dollars?\\b|usd\\b|\\$)"],
];
function foreignBudget(message) {
  const text = digits(fold(message)).toLowerCase().replace(/(\d),(?=\d{3})/g, "$1");
  for (const [code, rate, unit] of RATES) {
    const found = new RegExp(`([0-9]{2,7})\\s*${unit}|${unit}\\s*([0-9]{2,7})`).exec(text);
    const amount = Number(found?.[1] || found?.[2]);
    if (amount) return { amount, code, jod: Math.round((amount * rate) / 10) * 10 };
  }
  return null;
}
const converted = ({ amount, code, jod }, language) =>
  language === "ar"
    ? `${amount} ${code === "EUR" ? "يورو" : "دولار"} يعني تقريباً ${jod} دينار${code === "EUR" ? " بسعر اليوم، وسعر اليورو بتغير" : ""}.`
    : `${amount} ${code} is about ${jod} JOD${code === "EUR" ? " at a recent rate; the euro moves, so check it" : ""}.`;

const RECALL = /(?:حاكيلك|حكيتلك|حكيت لك|قلتلك|قلت لك|حكيتلكم)|\bdid i (?:say|tell)\b|\bwhat(?:'s| is| was) my budget\b/;
function recall(message, known, language) {
  const text = digits(fold(message)).toLowerCase();
  if (!RECALL.test(text) || /[0-9]/.test(text) || !/[?؟]|قديش|كم|شو|what|how many/.test(text)) return null;
  const ar = language === "ar";
  const parts = [
    known.guests && (ar ? `${known.guests} معزوم` : `${known.guests} guests`),
    known.budget && (ar ? `ميزانيتك ${known.budget} دينار` : `a budget of ${known.budget} JOD`),
  ].filter(Boolean);
  if (!parts.length) return ar ? "لسا ما حكيتلي عدد المعازيم ولا الميزانية." : "You have not told me the guests or the budget yet.";
  return ar ? `حكيتلي ${parts.join("، و")}.` : `You told me ${parts.join(" and ")}.`;
}

// "near such a roundabout": nothing is sorted by distance, so the reply must not say it is
const asksNear = (message) => /(?:^|\s)(?:[بع]?دوار|[بع]?شارع|قريبه? (?:من|على|ع)|جنب)\s|\bnear\b|\bclose to\b/.test(fold(message).toLowerCase());
const NOT_BY_DISTANCE = {
  ar: "ما بقدر أرتّب حسب القرب. العنوان مكتوب على كل إعلان، فشوفه قبل ما تختار.",
  en: "I can't sort by distance. Each listing shows its address, so check it before you choose.",
};

// "٢٥ شب" counts people: a model has read it as the 25th of شباط
function readHeadCount(message, updates) {
  const text = digits(fold(message)).trim();
  const found = /^(\d{1,4}) ?(?:شب|شباب|بنت|بنات|صبيه|صبايا|ولد|اولاد|زلمه|وحده|نفر|واحد|شخص|موظف|معزوم)[.!]*$/.exec(text);
  if (!found || Number(found[1]) < 1) return false;
  updates.guests = Number(found[1]);
  delete updates.date;
  return true;
}

// "الغيه" alone: about the request on file, and nothing to cancel without one
const asksCancelIt = (message) => /^(?:(?:طيب|يلا|لا|خلص)[\s,،]+)*(?:الغيه|الغيها|الغي|كنسله|كنسلها|كنسل|cancel it|cancel that)\s*[.!؟?]*$/.test(fold(message).toLowerCase().trim());
const NOTHING_TO_CANCEL = {
  ar: "ما عندك طلب حجز قائم ألغيه. إذا قصدك خدمة بالخطة، احكيلي اسمها وبشيلها.",
  en: "You have no open booking request to cancel. If you mean a service in the plan, name it and I will remove it.",
};

// "بتوسع ٩٠٠؟" asks about a hall; it does not say how many are coming
const CAPACITY = /(?:بتوسع|بتساع|بتكفي|بتساعي?) |\bcan (?:it|the hall|this hall) (?:fit|hold|take)\b/;
const asksCapacity = (message) => /[?؟]\s*$/.test(message) && !/بدي|بدنا|\b(?:need|want)\b/i.test(message) && CAPACITY.test(fold(message).toLowerCase());

// "الكيكة بتكفي الكل؟": no listing states servings, and a model makes them up
const CAKE = /كيك|قالب|جاتو|\bcakes?\b/;
const ENOUGH = /بتكفي|بتكف?ّ?ي|تكفي|يكفي|كافي|كم (?:شخص|واحد|حصه|حصة)|لكم (?:شخص|واحد)|\benough\b|\bhow many\b[^?]*\b(?:serves?|feeds?|slices)\b|\b(?:serves?|feeds?) how many\b/;
const asksServings = (message) => {
  const said = fold(message).toLowerCase();
  return CAKE.test(said) && ENOUGH.test(said) && !/بدي|بدنا|\b(?:need|want)\b/.test(said);
};
const SERVINGS_UNKNOWN = {
  ar: "ما بقدر أأكدلك: إعلانات الكيك اللي عنا ما بتقول لكم شخص بتكفي الكيكة، والسعر المكتوب لكيكة وحدة. اسأل المحل قبل ما تحجز، أو اكتبله عدد المعازيم بالملاحظة.",
  en: "I cannot confirm that: the cake listings do not say how many a cake serves, and the price shown is for one cake. Ask the shop before booking, or write your guest count in the request note.",
};

module.exports = {
  asksServings, SERVINGS_UNKNOWN,
  asksCapacity, readHeadCount, asksCancelIt, NOTHING_TO_CANCEL,
  asksVenueRules, VENUE_RULES_ANSWER, asksPayment, PAYMENT_ANSWER, asksCommission, COMMISSION_ANSWER,
  asksFuneral, NO_FUNERALS, foreignBudget, converted, recall, asksNear, NOT_BY_DISTANCE,
  impossibleDate, BAD_DATE, asksPriceGuarantee, PRICES_APPROXIMATE, asksAnswered, cateringTotal,
  asksDeposit, DEPOSIT_TERMS, halfPerson, WHOLE_PEOPLE, noMoney, nothingFree, asksEntertainer, NO_ENTERTAINERS,
};
