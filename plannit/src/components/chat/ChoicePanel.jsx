import { useEffect, useRef, useState } from "react";
import { categoriesApi } from "../../services/categoriesApi";
import { listingsApi } from "../../services/listingsApi";
import { XIcon } from "../Icons";
import { BUDGETS, CITIES, EVENTS, GUESTS, QUESTIONS, SERVICES, messageFor, starterServices } from "./choices";

// Listing cities are free text
const cityKeyOf = (city = "") => {
  const text = city.trim().toLowerCase();
  return CITIES.find((c) => text === c.key || text === c.ar.replace("ّ", "") || text === c.ar)?.key;
};

/** Which cities and services really have listings, so a tap never leads to an empty result. */
function useCatalog() {
  const [listings, setListings] = useState(null);
  useEffect(() => {
    let active = true;
    categoriesApi
      .list()
      .then(async ({ categories }) => {
        // One request per category (the API gives 50 at most), so no category is hidden
        const each = await Promise.all(categories.map((c) => listingsApi.search({ category: c.slug, limit: 50 })));
        if (active) setListings(each.flatMap((r) => r.listings));
      })
      .catch(() => active && setListings([]));
    return () => {
      active = false;
    };
  }, []);
  return listings;
}

const chip =
  "rounded-2xl border px-3.5 py-2 text-sm font-bold transition duration-150 active:scale-95 hover:-translate-y-0.5";
const idle =
  "bg-white dark:bg-[#211347] border-gray-200 dark:border-purple-500/30 text-gray-800 dark:text-purple-50 hover:border-[#8c3ddd]";
const picked = "bg-gradient-to-r from-[#6036de] to-[#9b2fd9] border-transparent text-white shadow-md";

/**
 * A few taps instead of typing. It starts at the first thing the assistant does not know,
 * every step can be skipped, and the answers go out as one message.
 */
export default function ChoicePanel({ language, details, start, disabled, onSubmit, onClose }) {
  const ar = language === "ar";
  const i = ar ? 0 : 1;
  const listings = useCatalog();
  const steps = ["eventType", "city", "guests", "budget", "services"];
  const [index, setIndex] = useState(() => Math.max(0, steps.indexOf(start)));
  const [answers, setAnswers] = useState({});
  const [who, setWho] = useState(null);
  const [services, setServices] = useState(null); // null = not touched yet
  const [other, setOther] = useState("");
  const step = steps[index];
  const box = useRef(null);
  // Steps differ in height: keep the whole panel, button included, on the screen
  useEffect(() => {
    box.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [step, listings]);
  const current = { ...details, ...answers };

  const present = new Set((listings || []).map((l) => l.category?.slug));
  const offered = SERVICES.filter((s) => !listings?.length || present.has(s.key));
  const cityKeys = new Set((listings || []).map((l) => cityKeyOf(l.city)));
  const cities = CITIES.filter((c) => !cityKeys.size || cityKeys.has(c.key));
  const chosen = (services ?? (details.services?.length ? details.services : starterServices(current.eventType, who))).filter(
    (key) => offered.some((s) => s.key === key)
  );

  const submit = (extra = {}) => {
    const picks = { ...answers, ...extra };
    if (!Object.keys(picks).length) return onClose();
    onSubmit(messageFor(picks, language), picks);
  };
  const next = (patch = {}) => {
    setOther("");
    const merged = { ...answers, ...patch };
    setAnswers(merged);
    // Opened to change one thing: send it straight away
    if (start && start !== "eventType" && details.services?.length) return submit(patch);
    setIndex(index + 1);
  };
  const toggle = (key) => setServices(chosen.includes(key) ? chosen.filter((s) => s !== key) : [...chosen, key]);
  const typed = Number(other.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const valid = Number.isInteger(typed) && typed > 0 && typed <= (step === "guests" ? 20000 : 10000000);

  const numbers = (values, field, unit) => (
    <>
      {values.map((value) => (
        <button key={value} type="button" onClick={() => next({ [field]: value })} className={`${chip} ${current[field] === value ? picked : idle}`}>
          {value}
          {unit && <span className="text-xs opacity-70"> {unit}</span>}
        </button>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) next({ [field]: typed });
        }}
        className="flex items-center gap-1"
      >
        <input
          inputMode="numeric"
          value={other}
          onChange={(e) => setOther(e.target.value)}
          placeholder={ar ? "رقم تاني" : "Other"}
          aria-label={ar ? "رقم تاني" : "Another number"}
          className="w-24 rounded-2xl border border-gray-200 dark:border-purple-500/30 bg-white dark:bg-[#211347] px-3 py-2 text-sm outline-none focus:border-[#8c3ddd] text-gray-900 dark:text-white"
        />
        {valid && (
          <button type="submit" className={`${chip} ${picked}`}>
            {ar ? "تمام" : "OK"}
          </button>
        )}
      </form>
    </>
  );

  return (
    <section
      ref={box}
      dir={ar ? "rtl" : "ltr"}
      aria-label={ar ? "اختار بالكبس" : "Tap to choose"}
      className="rounded-3xl border border-purple-200/70 dark:border-purple-500/30 bg-white/95 dark:bg-[#1b1038] p-4 shadow-lg animate-fade-in"
    >
      <header className="flex items-center gap-3">
        <div className="flex gap-1.5" aria-hidden="true">
          {steps.map((name, n) => (
            <span key={name} className={`h-1.5 rounded-full transition-all duration-300 ${n === index ? "w-6 bg-[#8c3ddd]" : n < index ? "w-1.5 bg-[#8c3ddd]" : "w-1.5 bg-purple-200 dark:bg-purple-500/30"}`} />
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label={ar ? "إغلاق" : "Close"} className="ms-auto text-gray-400 hover:text-gray-600 dark:hover:text-purple-100">
          <XIcon className="w-4 h-4" />
        </button>
      </header>

      <h2 key={step} className="mt-2 mb-3 text-base font-extrabold text-gray-900 dark:text-white animate-fade-in">
        {QUESTIONS[step][i]}
      </h2>

      {step === "eventType" && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {EVENTS.map((event) => (
            <button key={event.key} type="button" onClick={() => next({ eventType: event.key })} className={`${chip} py-3 ${current.eventType === event.key ? picked : idle}`}>
              <span className="block text-2xl" aria-hidden="true">{event.icon}</span>
              {event[ar ? "ar" : "en"]}
            </button>
          ))}
        </div>
      )}
      {step === "city" && (
        <div className="flex flex-wrap gap-2">
          {cities.map((city) => (
            <button key={city.key} type="button" onClick={() => next({ city: city.key })} className={`${chip} ${current.city === city.key ? picked : idle}`}>
              📍 {city[ar ? "ar" : "en"]}
            </button>
          ))}
        </div>
      )}
      {step === "guests" && <div className="flex flex-wrap gap-2">{numbers(GUESTS, "guests")}</div>}
      {step === "budget" && <div className="flex flex-wrap gap-2">{numbers(BUDGETS, "budget", ar ? "دينار" : "JOD")}</div>}
      {step === "services" && (
        <>
          {current.eventType === "wedding" && !details.services?.length && (
            <div className="flex gap-2 mb-2">
              {[["groom", "العريس", "Groom"], ["bride", "العروس", "Bride"]].map(([key, a, e]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={who === key}
                  onClick={() => {
                    setWho(who === key ? null : key);
                    setServices(null);
                  }}
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${who === key ? picked : idle}`}
                >
                  {ar ? `أنا ${a}` : `I am the ${e.toLowerCase()}`}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-[34vh] overflow-y-auto p-0.5">
            {offered.map((service) => (
              <button
                key={service.key}
                type="button"
                aria-pressed={chosen.includes(service.key)}
                onClick={() => toggle(service.key)}
                className={`rounded-2xl border px-1 py-2 text-[11px] leading-tight font-bold transition active:scale-95 ${chosen.includes(service.key) ? picked : idle}`}
              >
                <span className="block text-xl" aria-hidden="true">{service.icon}</span>
                {service[ar ? "ar" : "en"]}
              </button>
            ))}
          </div>
        </>
      )}

      <footer className="mt-3 flex items-center gap-2">
        {index > 0 && (
          <button type="button" onClick={() => setIndex(index - 1)} className="text-xs font-bold text-gray-500 dark:text-purple-300 px-2 py-2">
            {ar ? "رجوع" : "Back"}
          </button>
        )}
        {step === "services" ? (
          <button
            type="button"
            disabled={disabled || !chosen.length}
            onClick={() => submit({ services: chosen })}
            className="ms-auto rounded-2xl bg-gradient-to-r from-[#6036de] to-[#c026d3] px-5 py-2.5 text-sm font-extrabold text-white shadow-md transition active:scale-95 disabled:opacity-40"
          >
            {ar ? `✨ ورجيني الخطة (${chosen.length})` : `✨ Show my plan (${chosen.length})`}
          </button>
        ) : (
          <button type="button" onClick={() => next()} className="ms-auto text-xs font-bold text-[#8c3ddd] dark:text-fuchsia-300 px-2 py-2">
            {ar ? "تخطّي" : "Skip"}
          </button>
        )}
      </footer>
    </section>
  );
}
