import { BUDGETS, EVENTS, GUESTS, QUESTIONS, messageFor, nextMissing } from "./choices";

const chip =
  "whitespace-nowrap rounded-full border border-purple-200 dark:border-purple-500/40 bg-white dark:bg-[#1b1038] px-3.5 py-1.5 text-xs font-bold text-[#6b2bc0] dark:text-purple-100 transition active:scale-95 hover:border-[#8c3ddd]";

/** Under the last answer: the next thing to tap, so the customer never has to guess what to say. */
export default function NextSteps({ language, details, onSend, onOpen }) {
  const ar = language === "ar";
  const missing = nextMissing(details);
  const send = (picks) => onSend(messageFor(picks, language), picks);
  const quick = {
    eventType: EVENTS.map((e) => [`${e.icon} ${e[ar ? "ar" : "en"]}`, { eventType: e.key }]),
    guests: GUESTS.map((n) => [`${n}`, { guests: n }]),
    budget: BUDGETS.map((n) => [`${n} ${ar ? "دينار" : "JOD"}`, { budget: n }]),
  }[missing];

  return (
    <div dir={ar ? "rtl" : "ltr"} className="ms-10 animate-fade-in">
      {missing && missing !== "services" && <p className="mb-1.5 text-[11px] font-bold text-gray-500 dark:text-purple-300/70">{QUESTIONS[missing][ar ? 0 : 1]}</p>}
      <div className="flex flex-wrap gap-1.5">
        {/* Only the panel knows which cities have listings */}
        {missing === "city" && (
          <button type="button" onClick={() => onOpen("city")} className={chip}>
            {ar ? "📍 اختار المحافظة" : "📍 Pick the city"}
          </button>
        )}
        {quick?.map(([label, picks]) => (
          <button key={label} type="button" onClick={() => send(picks)} className={chip}>
            {label}
          </button>
        ))}
        <button type="button" onClick={() => onOpen("services")} className={chip}>
          {details.services?.length ? (ar ? "➕ زيد أو شيل خدمة" : "➕ Add or remove") : ar ? "🧩 اختار الخدمات" : "🧩 Pick services"}
        </button>
        {details.budget && (
          <button type="button" onClick={() => onOpen("budget")} className={chip}>
            {ar ? "💰 غيّر الميزانية" : "💰 Change budget"}
          </button>
        )}
      </div>
    </div>
  );
}
