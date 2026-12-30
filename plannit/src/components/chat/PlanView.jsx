import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { listingPrice, listingTitle } from "../../i18n/providerMessages";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { FALLBACK_IMG, handleImgError } from "../../utils/images";
import BookingRequestModal from "../bookings/BookingRequestModal";
import { SERVICES } from "./choices";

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
    if (listing.tier) return ar ? listing.what : `for ${listing.tier} guests`;
    return ar ? listing.what : null;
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
                {chosen && chosen.id === group.listings[0]?.id && !group.warning && REASONS[group.reason] && (
                  <span className="ms-auto rounded-full bg-purple-50 dark:bg-purple-500/20 px-2 py-0.5 text-[10px] text-[#6b2bc0] dark:text-purple-100">{REASONS[group.reason][i]}</span>
                )}
              </p>
              {group.warning && <p className="text-xs text-amber-700 dark:text-amber-300">{group.warning}</p>}
              {chosen && option(chosen, group, true)}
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
