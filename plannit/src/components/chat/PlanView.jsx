import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { listingPrice, listingTitle } from "../../i18n/providerMessages";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { FALLBACK_IMG, handleImgError } from "../../utils/images";
import BookingRequestModal from "../bookings/BookingRequestModal";
import { SERVICES } from "./choices";

// Three ways to fill the same services, as the server picked them
const LEVELS = [
  ["saver", "اقتصادية", "Saver"],
  ["balanced", "متوازنة", "Balanced"],
  ["best", "الأعلى تقييماً", "Top rated"],
];

const range = (row) => (row.min && row.max && row.min !== row.max ? `${row.min}–${row.max}` : `${row.min || row.max || ""}`);

const REASONS = {
  rated: ["أعلى تقييم يناسبك", "Best rated that fits"],
  cheapest: ["أوفر خيار مناسب", "Best value that fits"],
  only: ["الخيار المتوفر", "The one available"],
};

/**
 * The plan under an answer: the total against the budget, then one row for each service.
 * Picking another option in a row changes the total at once.
 */
export default function PlanView({ groups, details, onBooked }) {
  const { language: appLanguage } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [booking, setBooking] = useState(null);
  const [picked, setPicked] = useState({});
  const [open, setOpen] = useState(null);
  const [listed, setListed] = useState(null);

  // It speaks the language of the answer it sits under, not of the app's buttons
  const ar = /[\u0600-\u06FF]/.test(groups[0].note);
  const i = ar ? 0 : 1;
  const language = ar ? "ar" : "en";
  const money = (n) => `${Math.round(n).toLocaleString("en")} ${ar ? "دينار" : "JOD"}`;

  const rows = groups.map((group) => ({
    group,
    meta: SERVICES.find((s) => s.key === group.category),
    chosen: group.listings.find((l) => l.id === picked[group.category]) || group.listings[0],
  }));
  const plan = rows.length > 1;
  const budget = groups[0].budget;
  const priced = rows.filter((r) => r.chosen?.cost != null);
  const total = priced.reduce((sum, r) => sum + r.chosen.cost, 0);
  const left = budget ? budget - total : null;
  const unpriced = rows.length - priced.length;
  const approximate = rows.some((r) => r.chosen?.priceApproximate);

  const price = (listing) => (listing.cost != null ? money(listing.cost) : listingPrice(listing, language));
  const what = (listing) => {
    if (ar) return listing.what;
    return listing.whatEn || (listing.tier ? `for ${listing.tier} guests` : null);
  };

  // Each level as a choice per service, with its total; levels that come out the same are shown once
  const choiceAt = (level) =>
    Object.fromEntries(rows.map(({ group }) => [group.category, group.levels?.[level] || group.listings[0]?.id]));
  const totalAt = (choice) =>
    rows.reduce((sum, { group }) => sum + (group.listings.find((l) => l.id === choice[group.category])?.cost || 0), 0);
  const plans = [];
  if (plan && rows.every(({ group }) => group.levels)) {
    const preferred = groups[0].level || "balanced";
    for (const [key, ...labels] of [...LEVELS].sort((a) => (a[0] === preferred ? -1 : 0))) {
      const choice = choiceAt(key);
      const same = JSON.stringify(choice);
      if (!plans.some((p) => p.same === same)) plans.push({ key, label: labels[i], choice, same, total: totalAt(choice) });
    }
    plans.sort((a, b) => LEVELS.findIndex((l) => l[0] === a.key) - LEVELS.findIndex((l) => l[0] === b.key));
  }
  const current = JSON.stringify(Object.fromEntries(rows.map(({ group, chosen }) => [group.category, chosen?.id])));

  // Every price the business has, with the size that fits this guest count marked
  const priceRows = (listing) => {
    const fits = listing.tier ? listing.what : null;
    return (
      <ul className="mt-1 rounded-xl bg-gray-50 dark:bg-purple-500/10 divide-y divide-gray-100 dark:divide-purple-500/15">
        {listing.prices.map((row, at) => (
          <li key={at} className={`flex items-baseline justify-between gap-3 px-3 py-1.5 text-[11px] ${fits && row.name === fits ? "font-extrabold text-[#6b2bc0] dark:text-fuchsia-200" : "text-gray-600 dark:text-purple-200/80"}`}>
            <span dir="auto" className="min-w-0">
              {(ar ? row.name : row.nameEn || row.name)}
              {row.unconfirmed && <span className="text-amber-600 dark:text-amber-300"> ({ar ? "بده تأكيد" : "to confirm"})</span>}
            </span>
            <span dir={ar ? "rtl" : "ltr"} className="shrink-0 whitespace-nowrap font-bold">
              {range(row)} {ar ? "دينار" : "JOD"}
              {(ar ? row.unit : row.unitEn) && <span className="font-normal opacity-70"> {ar ? row.unit : row.unitEn}</span>}
            </span>
          </li>
        ))}
      </ul>
    );
  };

  const option = (listing, group, main) => (
    <div key={listing.id} className="flex items-center gap-3">
      <button type="button" onClick={() => navigate(`/listings/${listing.id}`)} aria-label={listingTitle(listing, language)} className="shrink-0">
        <img src={listing.coverImage || FALLBACK_IMG} alt="" onError={handleImgError} className={`${main ? "w-14 h-14" : "w-11 h-11"} rounded-xl object-cover`} />
      </button>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-gray-900 dark:text-white truncate">{listingTitle(listing, language)}</p>
        <p className="text-xs text-gray-500 dark:text-purple-300/80">
          <span className="font-extrabold text-[#8c3ddd] dark:text-fuchsia-300">{price(listing)}</span>
          {listing.rating != null && <span> · ★ {listing.rating}</span>}
        </p>
        {what(listing) && <p className="text-[11px] leading-snug text-gray-500 dark:text-purple-300/60">{what(listing)}</p>}
        {listing.otherEvent && (
          <p className="text-[11px] font-bold text-amber-600 dark:text-amber-300">{ar ? "ما ذكروا سعر خاص لمناسبتك، اسألهم" : "No price listed for your event, ask them"}</p>
        )}
        {main && listing.oneCake && <p className="text-[11px] font-bold text-amber-600 dark:text-amber-300">{listing.oneCake[language]}</p>}
        {listing.suitable === false && (
          <p className="text-[11px] font-bold text-amber-600 dark:text-amber-300">{ar ? "مش مؤكد إنها متوفرة لمناسبتك، اسألهم" : "Not confirmed for your event, ask them"}</p>
        )}
      </div>
      {main ? (
        listing.bookable && user?.role === "customer" && (
          <button type="button" onClick={() => setBooking(listing)} className="shrink-0 px-3 py-2 rounded-xl bg-gradient-to-r from-[#6036de] to-[#9b2fd9] text-white text-xs font-bold">
            {ar ? "احجز" : "Book"}
          </button>
        )
      ) : (
        <button
          type="button"
          onClick={() => {
            setPicked((all) => ({ ...all, [group.category]: listing.id }));
            setOpen(null);
          }}
          className="shrink-0 px-3 py-1.5 rounded-xl border border-[#8c3ddd]/40 text-[#8c3ddd] dark:text-fuchsia-300 text-xs font-bold"
        >
          {ar ? "اختار" : "Choose"}
        </button>
      )}
    </div>
  );

  return (
    <div dir={ar ? "rtl" : "ltr"} className="mt-2 sm:ms-10 w-full sm:w-[calc(100%-2.5rem)] max-w-lg overflow-hidden rounded-3xl border border-gray-200/80 dark:border-purple-500/25 bg-white dark:bg-[#1b1038] shadow-sm">
      {plan && (
        <header className="p-4 bg-gradient-to-br from-[#6036de] to-[#9b2fd9] text-white">
          <p className="text-xs font-bold opacity-80">{ar ? `خطتك · ${rows.length} خدمات` : `Your plan · ${rows.length} services`}</p>
          <p className="mt-1 text-2xl font-extrabold">
            {money(total)}
            {budget && <span className="text-sm font-bold opacity-80"> {ar ? "من" : "of"} {money(budget)}</span>}
          </p>
          {budget && (
            <>
              <div className="mt-2 h-2 rounded-full bg-white/25" aria-hidden="true">
                <div className={`h-full rounded-full transition-all duration-500 ${left < 0 ? "bg-amber-300" : "bg-emerald-300"}`} style={{ width: `${Math.min(100, (total / budget) * 100)}%` }} />
              </div>
              <p className="mt-1.5 text-xs font-bold">
                {left < 0 ? (ar ? `فوق ميزانيتك بـ ${money(-left)}` : `${money(-left)} over your budget`) : ar ? `بيضل معك ${money(left)}` : `${money(left)} left`}
              </p>
            </>
          )}
          {unpriced > 0 && <p className="mt-1 text-[11px] opacity-80">{ar ? `${unpriced} خدمة سعرها مش محسوب` : `${unpriced} not priced yet`}</p>}
          {plans.length > 1 && (
            <div className="mt-3 flex gap-1.5">
              {plans.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={p.same === current}
                  onClick={() => setPicked(p.choice)}
                  className={`flex-1 rounded-2xl px-2 py-1.5 text-center transition ${p.same === current ? "bg-white text-[#6b2bc0]" : "bg-white/15 text-white"}`}
                >
                  <span className="block text-[11px] font-bold">{p.label}</span>
                  <span className="block text-sm font-extrabold">{money(p.total)}</span>
                </button>
              ))}
            </div>
          )}
        </header>
      )}

      <ul className="divide-y divide-gray-100 dark:divide-purple-500/15">
        {rows.map(({ group, meta, chosen }) => {
          const others = group.listings.filter((l) => l.id !== chosen?.id);
          const expanded = !plan || open === group.category;
          return (
            <li key={group.category} className="p-3 space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-gray-600 dark:text-purple-200">
                <span aria-hidden="true">{meta?.icon}</span>
                {meta?.[language] || group.name}
                {chosen && chosen.id === group.listings[0]?.id && !group.warning && (!group.level || group.level === "balanced") && REASONS[group.reason] && (
                  <span className="ms-auto rounded-full bg-purple-50 dark:bg-purple-500/20 px-2 py-0.5 text-[10px] text-[#6b2bc0] dark:text-purple-100">{REASONS[group.reason][i]}</span>
                )}
              </p>
              {group.warning && <p className="text-xs text-amber-700 dark:text-amber-300">{group.warning}</p>}
              {chosen && option(chosen, group, true)}
              {chosen?.prices?.length > 1 && (
                <div>
                  <button type="button" aria-expanded={listed === group.category} onClick={() => setListed(listed === group.category ? null : group.category)} className="text-xs font-bold text-gray-500 dark:text-purple-300/80 underline underline-offset-2">
                    {listed === group.category ? (ar ? "إخفاء الأسعار" : "Hide prices") : ar ? `كل الأسعار (${chosen.prices.length})` : `All prices (${chosen.prices.length})`}
                  </button>
                  {listed === group.category && priceRows(chosen)}
                </div>
              )}
              {others.length > 0 && expanded && <div className="ms-3 ps-3 space-y-2 border-s-2 border-purple-100 dark:border-purple-500/25">{others.map((l) => option(l, group, false))}</div>}
              {others.length > 0 && plan && (
                <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : group.category)} className="text-xs font-bold text-[#8c3ddd] dark:text-fuchsia-300">
                  {expanded ? (ar ? "إخفاء" : "Hide") : ar ? `خيارات تانية (${others.length})` : `Other options (${others.length})`}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {approximate && (
        <p className="px-4 py-2.5 text-[11px] text-gray-500 dark:text-purple-300/70 bg-gray-50 dark:bg-purple-500/10">
          {ar ? "الأسعار تقريبية، بتتأكد مع المحل قبل الحجز." : "Prices are approximate; confirm with the business before booking."}
        </p>
      )}

      <BookingRequestModal
        open={Boolean(booking)}
        listing={booking}
        listingTitleText={booking ? listingTitle(booking, appLanguage) : ""}
        language={appLanguage}
        initial={{
          eventDate: details.date || "",
          guestCount: details.guests ? String(details.guests) : "",
          message: appLanguage === "ar" ? "مرحبا، حابب أحجز لمناسبتي." : "Hello, I would like to book for my event.",
        }}
        onClose={() => setBooking(null)}
        onSent={(sent) => {
          const title = listingTitle(booking, appLanguage);
          setBooking(null);
          onBooked(sent, title);
        }}
      />
    </div>
  );
}
