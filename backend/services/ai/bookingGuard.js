// The chat cannot book, so a reply that says it did (or will) is never shown.
// The assistant saying it books, booked or sent something itself: never true
const BY_IT = [
  /(^|[\s،.!])(و)?(حجزتلك|حجزنالك|حجزنا|بحجزلك|رح\s+[أا]حجز)/,
  /(^|[\s،.!])(و)?(بعتت|بعتنا|أرسلت|ارسلت|أرسلنا|ارسلنا)\s+(طلب|الطلب)/,
  /(^|[\s،.!])(و)?(حجزت\s+(لك|إلك|الك|ليك)|صار(ت)?\s+محجوز(ة)?\s+(لك|إلك|الك))/,
  /^\s*(تمام|أكيد|ماشي|تم)[،,!]?\s+حجز\s/,
  /\b(i('ve| have)? booked|i('ll| will) book|i('ve| have)? sent (your|the|a) (booking )?request|is (now )?booked for you)\b/i,
];
// The same claims as English puts them
BY_IT.push(
  /\b(?:i(?:'ve| have|'ll| will| can| just)? (?:reserved|reserve)|i(?:'ll| will| can) (?:book|(?:make|place|send) (?:the |a |your )?(?:booking|reservation|request))|let me (?:book|reserve))\b/i,
  /\b(?:consider it (?:booked|reserved)|(?:it(?:'s| is)|you(?:'re| are) all set,? it(?:'s| is)) (?:now )?(?:booked|reserved)(?: for you)?)\b/i,
  /^\s*(?:done[,!.]?\s+)?(?:booked|reserved)\s*[.!]/i
);
// Putting a named hall "into the plan" for the user: the assistant can do no such thing
BY_IT.push(
  /(^|[\s،.!])(و)?((رح|راح)\s+[أا]?(ضيف|ضفلك|ثبت|سجل)(لك)?|(ضفت|ثبتت|سجلت)(لك)?)\s+(ال)?(قاع[ةه]|صال[ةه])/,
  /\bi('ll| will|'ve| have)? add(ed)? [^.!?]*\bhall\b[^.!?]*\bplan\b/i
);
// Promising to edit a request or to chase the business: the chat can do neither
BY_IT.push(
  /(^|[\s،.!])(و)?((أنا|انا|رح)\s+)?(أحدّ?ث|احدّ?ث|بحدّ?ث)(ه|ها)?(\s+(لك|الك|إلك)|لك)/,
  /(^|[\s،.!])(و)?((رح\s+)(أ|ا)تواصل مع(هم|اهم|ه)|بساوي مع(اهم|هم))/
);
// "لغيته": the chat cancels nothing
BY_IT.push(/(^|[\s،.!])(و)?(لغيته|لغيتها|ألغيته|ألغيتها|الغيته|الغيتها|كنسلته|كنسلتها|لغيتلك)/, /\bi(?:'ve| have)? cancell?ed (?:it|that)\b/i);
// Said of a booking: true only when the provider has accepted one
const CONFIRMED = [
  /(^|[\s،.!])(و)?(تم(ت)?\s+(ال)?(حجز|تأكيد)|حجزك\s+(مؤكد|تأكد))/,
  /\b(booking|reservation) (is |has been )?confirmed\b/i,
];
// Said of a request: true only when the user has one on file
const SENT = [
  /(^|[\s،.!])(و)?(انبعت\s+(طلب|الطلب)|تم\s+(إرسال|ارسال)\s+(طلب|الطلب|الحجز))/,
  /\b(booking )?request (was|has been) sent\b/i,
];
// Cancelling or changing a request: the chat can do neither
BY_IT.push(
  /(^|[\s،.!])(و)?(ألغيت|الغيت|لغيت|ألغينا|الغينا|كنسلت|كنسلنا|عدلت|عدّلت|أجلت|أجّلت)(لك|لكم|لكِ)?\s+(ال)?(حجز|طلب|موعد)/,
  /\bi(?:'ve| have|'ll| will| can)? (?:just )?(?:cancel(?:l?ed)?|changed?|updated?|rescheduled?|moved?) (?:your |the |that )(?:booking|reservation|request)\b/i
);
// Nor can a request be edited on "My bookings": it is cancelled and sent again
BY_IT.push(
  /(^|[\s،.!])(و)?(عدل|عدّل|تعدل|تعدّل|بتعدل|بتعدّل)(ه)?\s+(ال)?(طلب|حجز|تاريخ)[^.!؟\n]{0,25}حجوزاتي/,
  /\b(?:update|edit|change|modify)\b[^.!?\n]{0,40}\b(?:in|from|under) my bookings\b/i
);
// The date of a request on file never changes from the chat
const MOVED = [
  /(^|[\s،.!])(و)?(صار(ت)?|غيرت(لك)?|غيّرت(لك)?|عدلت(لك)?|عدّلت(لك)?|أجلت(لك)?|أجّلت(لك)?)\s+(ال)?(موعد|تاريخ)/,
  /\b(?:i(?:'ve| have)? (?:moved|changed|updated) (?:the|your) date|the date is now)\b/i,
  /(^|[\s،.!])(و)?(أجلتها|أجّلتها|أجلتلك|قدمتها|قدمتلك|أخرتها|أخرتلك|عدلتها|عدّلتها|غيرتها|غيّرتها|نقلتها)[^.!؟?\n]{0,25}(سبت|أحد|اثنين|تنين|ثلاثا|تلاتا|أربعا|خميس|جمعة|يومين|أسبوع|حجز|موعد|تاريخ)/,
  /\bi(?:'ve| have)? (?:made|pushed|moved|shifted|postponed|rescheduled|changed) (?:it|your (?:booking|reservation|request))\b[^.!?\n]{0,30}\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|day|days|week|weeks)\b/i,
];
// True only once the user has cancelled one
const CANCELLED = [
  /(^|[\s،.!])(و)?(تم(ت)?\s+(ال)?(إلغاء|الغاء)(ه)?)(?![\u0621-\u064A])/,
  /(^|[\s،.!])(و)?(تم(ت)?\s+(إلغاء|الغاء|تعديل|تغيير|تأجيل)\s+(ال)?(حجز|طلب|موعد)|(حجزك|طلبك)\s+(انلغى|الغي|ملغي))/,
  /\b(?:booking|reservation|request) (?:has been |was |is now |is )(?:cancell?ed|changed|updated|moved|rescheduled)\b/i,
];
// "not", "not yet", "if", "when", "after": the thing has not been claimed
const NEGATION = /(^|\s)(ما|مش|مو|لا|لسا|لما|إذا|اذا|بعد ما|بعدما|once|after|when|if)\s*$/i;

// "You sent a request" is about the user; the Arabic verb alone reads either way
const YOU = /(^|\s)(و)?(إنت|انت|إنتي|انتي|حضرتك|إنك|انك|شكلك)\s*$/;
// Said of what happens later: "once the provider accepts, it is booked"
const LATER = /(لما|بعد ما|بعدما|بمجرد ما|\bonce\b|\bafter\b)[^.!؟?]*$/i;

/** @param {{status: string}[]} bookings the user's own booking requests */
function claimsBooking(reply, bookings = []) {
  const accepted = bookings.some((b) => b.status === "ACCEPTED");
  const cancelled = bookings.some((b) => b.status === "CANCELLED");
  const patterns = [...BY_IT, ...(accepted ? [] : CONFIRMED), ...(bookings.length ? [] : SENT), ...(cancelled ? [] : CANCELLED), ...(bookings.some((b) => b.status === "PENDING" || b.status === "ACCEPTED") ? MOVED : [])];
  return patterns.some((pattern) => {
    const match = pattern.exec(reply);
    if (!match) return false;
    const before = reply.slice(0, match.index + (match[1] || "").length);
    if (bookings.length && YOU.test(before)) return false;
    if (CANCELLED.includes(pattern) && LATER.test(before)) return false;
    if (CONFIRMED.includes(pattern) && LATER.test(before)) return false;
    return !NEGATION.test(before);
  });
}

// "We have no cars / ratings / phone numbers": the site has all three
const DENIES = /(?:ما (?:عنا|عندنا|في(?: عنا| عندنا)?)|لا يوجد|مافي)\s+(?:أي\s+|اي\s+)?(?:ال)?(?:سيارات|مواصلات|تقييم|تقييمات|أرقام|ارقام)|\b(?:we (?:don't|do not) have|there(?: is|'s| are) no) (?:any )?(?:transport\w*|cars?|ratings?|reviews?|phone numbers?)\b/i;
const deniesWhatExists = (reply) => DENIES.test(reply);

module.exports = { claimsBooking, deniesWhatExists };
