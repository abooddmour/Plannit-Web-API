// Adds one test admin, one test customer and clearly marked test listings, once. Never runs without DEMO_PASSWORD.
const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");

const LISTINGS = [
  ["venues", "قاعة الياسمين (تجريبي)", "Jasmine Hall (test)", "Irbid", 600, 200],
  ["venues", "قاعة النخيل (تجريبي)", "Palm Hall (test)", "Irbid", 850, 300],
  ["venues", "قاعة عمّان (تجريبي)", "Amman Hall (test)", "Amman", 1200, 250],
  ["photography", "استوديو لمحة (تجريبي)", "Lamha Studio (test)", "Irbid", 180, null],
  ["cakes-sweets", "حلويات سكّر (تجريبي)", "Sukkar Sweets (test)", "Irbid", 90, null],
  ["djs-music", "دي جي نغم (تجريبي)", "DJ Nagham (test)", "Irbid", 150, null],
];

const ACCOUNTS = [
  ["admin@demo.test", "أدمن تجريبي", "ADMIN"],
  ["customer@demo.test", "زبون تجريبي", "CUSTOMER"],
];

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
    if (await prisma.user.findUnique({ where: { email: "provider1@demo.test" } })) return;
    const categories = Object.fromEntries((await prisma.category.findMany()).map((c) => [c.slug, c.id]));
    for (const [index, [slug, titleAr, titleEn, city, price, capacity]] of LISTINGS.entries()) {
      const user = await prisma.user.create({
        data: {
          name: titleAr,
          email: `provider${index + 1}@demo.test`,
          passwordHash,
          role: "PROVIDER",
          providerProfile: { create: { businessName: titleAr, city } },
        },
        include: { providerProfile: true },
      });
      await prisma.listing.create({
        data: {
          titleAr,
          titleEn,
          descriptionAr: "إعلان تجريبي للعرض فقط",
          descriptionEn: "Test listing for demo only",
          city,
          pricingType: "FIXED",
          priceAmount: price,
          capacity,
          contactPhone: "0790000000",
          status: "APPROVED",
          categoryId: categories[slug],
          providerProfileId: user.providerProfile.id,
        },
      });
    }
    console.log("Added test listings");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
