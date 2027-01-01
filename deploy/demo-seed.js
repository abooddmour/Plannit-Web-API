// Adds the test admin and customer and the Irbid businesses, once. Never runs without DEMO_PASSWORD.
// To take a business or only its photo off the site, list its number in irbid/takedown.json
// and delete plannit/public/vendors/irbid/<number>.jpg, which is served on its own.
const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");
const VENDORS = require("./irbid/vendors.json");
const takedown = require("./irbid/takedown.json");
// Vendors whose price data was fixed after their listing was created
const CORRECTED = require("./irbid/corrected.json");
const { inEnglish } = require("../backend/services/ai/names");

const ACCOUNTS = [
  ["admin@demo.test", "أدمن تجريبي", "ADMIN"],
  ["customer@demo.test", "زبون تجريبي", "CUSTOMER"],
];
// The made-up listings of the first trial link
const TRIAL_EMAILS = [1, 2, 3, 4, 5, 6].map((n) => `provider${n}@demo.test`);

const NOT_JOINED = {
  ar: "المحل لسا مش مشترك بـ PLANNIT: طلب الحجز من الموقع ما بيوصله، فاتصل فيه على رقمه.",
  en: "This business has not joined PLANNIT yet: a request sent here does not reach it, so call its number.",
};

function descriptions(v) {
  const price = v.approximate ? "السعر تقريبي (تقدير مش منشور من المحل)" : "السعر منشور من المحل";
  const ar = [
    v.descriptionAr,
    v.offered && `الخدمات المعلنة: ${v.offered}`,
    v.priceFor && `السعر لشو: ${v.priceFor}. ${price}.`,
    v.rating && `التقييم على Google Maps: ${v.rating}`,
    v.services.length &&
      ["أسعار الخدمات بالدينار (بتتأكد مع المحل):", ...v.services.map((s) => `• ${s.name}: ${s.min === s.max ? s.min : `${s.min}–${s.max}`} ${s.unit}${s.unconfirmed ? " (بدها تأكيد)" : ""}`)].join("\n"),
    NOT_JOINED.ar,
  ];
  const en = [
    v.descriptionEn,
    v.priceFor && `The price covers: ${inEnglish(v.priceFor)}.`,
    v.approximate && "The price is an estimate, not one the business published.",
    v.rating && `Google Maps rating: ${v.rating}`,
    v.services.length &&
      ["Service prices in JOD (confirm with the business):", ...v.services.map((s) => `• ${inEnglish(s.name)}: ${s.min === s.max ? s.min : `${s.min}–${s.max}`} ${inEnglish(s.unit)}${s.unconfirmed ? " (to be confirmed)" : ""}`)].join("\n"),
    NOT_JOINED.en,
  ];
  return { descriptionAr: ar.filter(Boolean).join("\n\n"), descriptionEn: en.filter(Boolean).join("\n\n") };
}

async function main() {
  const password = process.env.DEMO_PASSWORD;
  if (!password) return;
  const prisma = new PrismaClient();
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    for (const [email, name, role] of ACCOUNTS) {
      // Existing accounts are left as they are
      await prisma.user.upsert({ where: { email }, update: {}, create: { email, name, role, passwordHash } });
    }
    // Hidden, not deleted: their booking history stays and they can be brought back
    await prisma.listing.updateMany({
      where: { providerProfile: { user: { email: { in: TRIAL_EMAILS } } }, status: "APPROVED" },
      data: { status: "DRAFT" },
    });
    const categories = Object.fromEntries((await prisma.category.findMany()).map((c) => [c.slug, c.id]));
    let added = 0;
    for (const v of VENDORS) {
      const email = `irbid${v.id}@demo.test`;
      const existing = await prisma.user.findUnique({ where: { email }, include: { providerProfile: { include: { listings: true } } } });
      const ids = existing?.providerProfile?.listings.map((l) => l.id) || [];
      if (takedown.listings.includes(v.id)) {
        await prisma.listing.updateMany({ where: { id: { in: ids } }, data: { status: "DRAFT" } });
      }
      if (takedown.photos.includes(v.id)) await prisma.listingImage.deleteMany({ where: { listingId: { in: ids } } });
      // Only the price fields of a listing whose description was never edited
      for (const listing of CORRECTED.includes(v.id) ? existing?.providerProfile?.listings || [] : []) {
        const untouched = listing.descriptionAr?.startsWith(v.descriptionAr) && listing.descriptionAr.endsWith(NOT_JOINED.ar);
        const current = listing.priceFor === v.priceFor && listing.services?.map((s) => s.name).join() === v.services.map((s) => s.name).join();
        if (untouched && !current) {
          const fixed = { priceAmount: v.price, priceFor: v.priceFor, services: v.services, ...descriptions(v) };
          await prisma.listing.update({ where: { id: listing.id }, data: fixed });
          Object.assign(listing, fixed);
        }
      }
      // Listings added before the English price list get it now; edited descriptions stay
      for (const listing of existing?.providerProfile?.listings || []) {
        const old = listing.descriptionEn || "";
        if (old.startsWith(v.descriptionEn) && old.endsWith(NOT_JOINED.en) && !old.includes("Service prices in JOD")) {
          await prisma.listing.update({ where: { id: listing.id }, data: { descriptionEn: descriptions(v).descriptionEn } });
        }
      }
      if (existing || takedown.listings.includes(v.id)) continue;
      // One nested write, so a failed build never leaves an account without its listing
      await prisma.user.create({
        data: {
          name: v.titleAr,
          email,
          passwordHash,
          role: "PROVIDER",
          providerProfile: {
            create: {
              businessName: v.titleAr,
              city: "Irbid",
              listings: {
                create: {
                  titleAr: v.titleAr,
                  titleEn: v.titleEn,
                  ...descriptions(v),
                  city: "Irbid",
                  area: v.area,
                  locationAr: v.address,
                  mapUrl: v.mapUrl,
                  pricingType: v.pricingType,
                  priceAmount: v.price,
                  priceApproximate: v.approximate,
                  priceFor: v.priceFor,
                  rating: v.rating,
                  services: v.services,
                  capacity: v.capacity,
                  contactPhone: v.phone,
                  status: "APPROVED",
                  categoryId: categories[v.category],
                  images: takedown.photos.includes(v.id) ? undefined : { create: { url: `/vendors/irbid/${v.id}.jpg` } },
                },
              },
            },
          },
        },
      });
      added += 1;
    }
    console.log(`Added ${added} Irbid listings`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
