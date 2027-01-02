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

const ANSWERED = /(انرفض|انقبل|رفضوا|رفضو|قبلوا|قبلو|وافقوا|وافقو|(?:الحجز|حجزي|الطلب|طلبي) (?:تاكد|مؤكد|موكد|مقبول|مرفوض))|\b(?:was|is|has) (?:it|my \w+) (?:been )?(?:accepted|rejected|declined|confirmed)\b|\bdid they (?:accept|reject|decline|confirm)\b/;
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

module.exports = {
  impossibleDate, BAD_DATE, asksPriceGuarantee, PRICES_APPROXIMATE, asksAnswered, cateringTotal,
  asksDeposit, DEPOSIT_TERMS, halfPerson, WHOLE_PEOPLE, noMoney, nothingFree, asksEntertainer, NO_ENTERTAINERS,
};
