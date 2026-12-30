// The things a customer can tap instead of typing, and the message those taps become.
export const EVENTS = [
  { key: "wedding", icon: "💍", ar: "عرس", en: "Wedding", msg: ["لعرس", "a wedding"] },
  { key: "engagement", icon: "💐", ar: "خطوبة", en: "Engagement", msg: ["لخطوبة", "an engagement"] },
  { key: "graduation", icon: "🎓", ar: "تخرّج", en: "Graduation", msg: ["لحفلة تخرج", "a graduation party"] },
  { key: "birthday", icon: "🎂", ar: "عيد ميلاد", en: "Birthday", msg: ["لعيد ميلاد", "a birthday"] },
];
// The app serves one governorate for now, so the chat does not ask which
export const HOME_CITY = "irbid";
export const CITIES = [
  { key: "irbid", ar: "إربد", en: "Irbid" },
  { key: "amman", ar: "عمّان", en: "Amman" },
  { key: "zarqa", ar: "الزرقاء", en: "Zarqa" },
  { key: "balqa", ar: "البلقاء", en: "Balqa" },
  { key: "madaba", ar: "مادبا", en: "Madaba" },
  { key: "karak", ar: "الكرك", en: "Karak" },
  { key: "tafilah", ar: "الطفيلة", en: "Tafilah" },
  { key: "maan", ar: "معان", en: "Ma'an" },
  { key: "aqaba", ar: "العقبة", en: "Aqaba" },
  { key: "jerash", ar: "جرش", en: "Jerash" },
  { key: "ajloun", ar: "عجلون", en: "Ajloun" },
  { key: "mafraq", ar: "المفرق", en: "Mafraq" },
];
export const SERVICES = [
  { key: "venues", icon: "🏛️", ar: "قاعة", en: "Venue" },
  { key: "photography", icon: "📸", ar: "تصوير", en: "Photography" },
  { key: "videography", icon: "🎥", ar: "فيديو", en: "Video" },
  { key: "decor", icon: "🎀", ar: "ديكور", en: "Decor" },
  { key: "flowers", icon: "🌹", ar: "ورد", en: "Flowers" },
  { key: "cakes-sweets", icon: "🍰", ar: "كيك وحلويات", en: "Cakes & sweets" },
  { key: "catering", icon: "🍽️", ar: "ضيافة", en: "Catering" },
  { key: "djs-music", icon: "🎶", ar: "دي جي", en: "DJ & music" },
  { key: "dresses", icon: "👗", ar: "فستان", en: "Dress" },
  { key: "menswear", icon: "🤵", ar: "بدلة", en: "Suit" },
  { key: "beauty-makeup", icon: "💄", ar: "مكياج", en: "Makeup" },
  { key: "invitations", icon: "💌", ar: "دعوات", en: "Invitations" },
  { key: "transportation", icon: "🚗", ar: "سيارة", en: "Car" },
  { key: "studios", icon: "🖼️", ar: "استوديو", en: "Studio" },
  { key: "planners", icon: "📋", ar: "منظّم حفلات", en: "Planner" },
];
export const GUESTS = [30, 50, 100, 200, 300];
export const BUDGETS = [300, 500, 1000, 2000, 5000];

export const QUESTIONS = {
  eventType: ["شو المناسبة؟", "What is the occasion?"],
  guests: ["كم معزوم تقريباً؟", "About how many guests?"],
  budget: ["قديش ميزانيتك؟", "What is your budget?"],
  services: ["شو بدك؟ اختار كل اللي بلزمك", "What do you need? Pick all that apply"],
};
export const ORDER = ["eventType", "guests", "budget", "services"];

/** The first thing the assistant does not know yet, or null. */
export const nextMissing = (details) =>
  ORDER.find((step) => (step === "services" ? !details.services?.length : !details[step])) || null;

export function starterServices(eventType, who) {
  const base = {
    wedding: ["venues", "photography", "decor"],
    engagement: ["venues", "photography", "decor"],
    birthday: ["venues", "cakes-sweets", "decor"],
    graduation: ["venues", "photography", "cakes-sweets"],
  }[eventType] || [];
  if (who === "bride") return [...base, "dresses", "beauty-makeup"];
  if (who === "groom") return [...base, "menswear"];
  return base;
}

/** The taps as one ordinary message, so the chat reads naturally and the model sees them too. */
export function messageFor(picks, language) {
  const ar = language === "ar";
  const i = ar ? 0 : 1;
  const name = (list, key) => list.find((item) => item.key === key)?.[ar ? "ar" : "en"] || key;
  const event = EVENTS.find((e) => e.key === picks.eventType);
  const services = picks.services?.map((key) => name(SERVICES, key)).join(ar ? "، " : ", ");
  const parts = [
    event && (ar ? `بدي أرتب ${event.msg[i]}` : `I am planning ${event.msg[i]}`),
    picks.city && (ar ? `بمحافظة ${name(CITIES, picks.city)}` : `in ${name(CITIES, picks.city)}`),
    picks.guests && (ar ? `عدد المعازيم ${picks.guests}` : `${picks.guests} guests`),
    picks.budget && (ar ? `ميزانيتي ${picks.budget} دينار` : `my budget is ${picks.budget} JOD`),
    services && (ar ? `بدي: ${services}` : `I need: ${services}`),
  ].filter(Boolean);
  return parts.join(ar ? "، " : ", ");
}
