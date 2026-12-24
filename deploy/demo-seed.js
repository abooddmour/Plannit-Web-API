// Adds one test admin, one test customer and clearly marked test listings. Safe to rerun; never deletes.
// Never runs without DEMO_PASSWORD.
const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");

// Invented businesses with test prices. The order fixes each provider's email, so only append.
// Photos are hotlinked from Unsplash.
const PLACEHOLDER_AR = "إعلان تجريبي للعرض فقط";
const LISTINGS = [
  { slug: "venues", ar: "قاعة الياسمين", en: "Jasmine Hall", city: "Irbid", area: "إيدون", price: 600, capacity: 200,
    photo: "1519167758481-83f550bb49b3",
    dar: "قاعة داخلية متوسطة بإضاءة دافئة، مناسبة للخطوبة والأعراس. السعر يشمل الطاولات والكراسي ونظام الصوت.",
    den: "A mid-size indoor hall with warm lighting for engagements and weddings. Tables, chairs and sound system included." },
  { slug: "venues", ar: "قاعة النخيل", en: "Palm Hall", city: "Irbid", area: "الحصن", price: 850, capacity: 300,
    photo: "1510076857177-7470076d4098",
    dar: "قاعة واسعة بسقف عالٍ ومنصة للعروسين ومواقف سيارات. مناسبة للأعراس الكبيرة.",
    den: "A spacious high-ceiling hall with a bridal stage and parking, suited to large weddings." },
  { slug: "venues", ar: "قاعة عمّان", en: "Amman Hall", city: "Amman", area: "خلدا", price: 1200, capacity: 250,
    photo: "1511795409834-ef04bbd61622",
    dar: "قاعة فاخرة بتنسيق طاولات كامل وإضاءة قابلة للتعديل وغرفة خاصة للعروس.",
    den: "An upscale hall with full table styling, adjustable lighting and a private bridal room." },
  { slug: "photography", ar: "استوديو لمحة", en: "Lamha Studio", city: "Irbid", area: "شارع الجامعة", price: 180,
    photo: "1516035069371-29a1b244cc32",
    dar: "مصوّر واحد لمدة 4 ساعات مع تسليم الصور معدّلة على رابط إلكتروني.",
    den: "One photographer for 4 hours, edited photos delivered through an online link." },
  { slug: "cakes-sweets", ar: "حلويات سكّر", en: "Sukkar Sweets", city: "Irbid", area: "وسط البلد", price: 90, type: "STARTING_FROM",
    photo: "1535254973040-607b474cb50d",
    dar: "كيك أعراس ومناسبات بطبقات وتصميم حسب الطلب، مع حلويات ضيافة.",
    den: "Custom tiered cakes for weddings and occasions, plus sweets for guests." },
  { slug: "djs-music", ar: "دي جي نغم", en: "DJ Nagham", city: "Irbid", area: "الحي الشرقي", price: 150,
    photo: "1470225620780-dba8ba36b745",
    dar: "دي جي مع سماعات وإضاءة لمدة 4 ساعات، وقائمة أغاني حسب طلبكم.",
    den: "DJ with speakers and lights for 4 hours, playlist of your choice." },
  { slug: "venues", ar: "قاعة الندى", en: "Al Nada Hall", city: "Irbid", area: "الحي الجنوبي", price: 350, capacity: 120,
    photo: "1464366400600-7168b8af9bc3",
    dar: "قاعة صغيرة واقتصادية مناسبة للخطوبة والحفلات العائلية.",
    den: "A small budget hall for engagements and family parties." },
  { slug: "photography", ar: "استوديو عدسة", en: "Adasa Studio", city: "Irbid", area: "إيدون", price: 400,
    photo: "1520854221256-17451cc331bf",
    dar: "مصوّرَين طوال الحفل مع ألبوم مطبوع وفيديو قصير.",
    den: "Two photographers for the whole event, a printed album and a short video." },
  { slug: "catering", ar: "مطبخ الديوان", en: "Al Diwan Catering", city: "Irbid", area: "شارع بغداد", price: 9, capacity: 500, type: "PER_PERSON",
    photo: "1555244162-803834f70033",
    dar: "منسف وضيافة أردنية للأعراس مع التوصيل. السعر للشخص الواحد.",
    den: "Mansaf and Jordanian catering for weddings, delivery included. Price per guest." },
  { slug: "catering", ar: "بوفيه المائدة", en: "Al Maeda Buffet", city: "Irbid", area: "شارع الجامعة", price: 16, capacity: 300, type: "PER_PERSON",
    photo: "1414235077428-338989a2e8c0",
    dar: "بوفيه مفتوح كامل مع مقبلات وأطباق رئيسية وطاقم خدمة. السعر للشخص الواحد.",
    den: "Full open buffet with starters, mains and serving staff. Price per guest." },
  { slug: "decor", ar: "ديكور لمسة", en: "Lamsa Decor", city: "Irbid", area: "الحي الشرقي", price: 200, type: "STARTING_FROM",
    photo: "1522673607200-164d1b6ce486",
    dar: "كوشة بسيطة وأنيقة مع كراسي العروسين وتنسيق ورد.",
    den: "A simple elegant bridal setting with couple chairs and floral styling." },
  { slug: "decor", ar: "ديكور ليالي", en: "Layali Decor", city: "Irbid", area: "إيدون", price: 450, type: "STARTING_FROM",
    photo: "1469371670807-013ccf25f16a",
    dar: "تنسيق كامل للمكان: كوشة وممر ورد ومدخل وطاولات.",
    den: "Full venue styling: bridal stage, flower aisle, entrance and tables." },
  { slug: "dresses", ar: "دار لولو للفساتين", en: "Lulu Bridal", city: "Irbid", area: "وسط البلد", price: 250, type: "STARTING_FROM",
    photo: "1594552072238-b8a33785b261",
    dar: "تأجير فساتين زفاف وخطوبة مع التعديل على المقاس.",
    den: "Wedding and engagement dress rental with fitting adjustments." },
  { slug: "menswear", ar: "بدلات الوقار", en: "Al Waqar Suits", city: "Irbid", area: "شارع الحصن", price: 60, type: "STARTING_FROM",
    photo: "1594938298603-c8148c4dae35",
    dar: "تأجير وتفصيل بدلات العريس مع القميص وربطة العنق.",
    den: "Groom suit rental and tailoring, shirt and tie included." },
  { slug: "beauty-makeup", ar: "صالون غزل", en: "Ghazal Salon", city: "Irbid", area: "شارع الجامعة", price: 150, type: "STARTING_FROM",
    photo: "1522335789203-aabd1fc54bc9",
    dar: "مكياج وتسريحة عروس مع جلسة تجربة قبل الموعد.",
    den: "Bridal makeup and hair with a trial session beforehand." },
  { slug: "flowers", ar: "ورد الربيع", en: "Spring Flowers", city: "Irbid", area: "الحي الجنوبي", price: 35, type: "STARTING_FROM",
    photo: "1523694576729-dc99e9c0f9b4",
    dar: "مسكة عروس وتنسيق ورد طبيعي للمناسبات.",
    den: "Bridal bouquets and fresh flower arrangements for occasions." },
];

const content = (l) => ({
  descriptionAr: l.dar,
  descriptionEn: l.den,
  area: l.area,
  pricingType: l.type || "FIXED",
});
const imageFor = (l) => ({ url: `https://images.unsplash.com/photo-${l.photo}?w=1200&h=800&fit=crop&q=75` });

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
    const categories = Object.fromEntries((await prisma.category.findMany()).map((c) => [c.slug, c.id]));
    for (const [index, l] of LISTINGS.entries()) {
      const email = `provider${index + 1}@demo.test`;
      const titleAr = `${l.ar} (تجريبي)`;
      const provider = await prisma.user.findUnique({
        where: { email },
        include: { providerProfile: { include: { listings: { include: { images: true } } } } },
      });
      if (provider) {
        const listing = provider.providerProfile?.listings.find((item) => item.titleAr === titleAr);
        // Only rows still holding the first placeholder text are filled in; edits made on the site stay
        if (listing && listing.descriptionAr === PLACEHOLDER_AR) {
          await prisma.listing.update({
            where: { id: listing.id },
            data: { ...content(l), ...(listing.images.length ? {} : { images: { create: imageFor(l) } }) },
          });
        }
        continue;
      }
      const user = await prisma.user.create({
        data: {
          name: titleAr,
          email,
          passwordHash,
          role: "PROVIDER",
          providerProfile: { create: { businessName: titleAr, city: l.city } },
        },
        include: { providerProfile: true },
      });
      await prisma.listing.create({
        data: {
          ...content(l),
          titleAr,
          titleEn: `${l.en} (test)`,
          city: l.city,
          priceAmount: l.price,
          capacity: l.capacity ?? null,
          contactPhone: "0790000000",
          status: "APPROVED",
          categoryId: categories[l.slug],
          providerProfileId: user.providerProfile.id,
          images: { create: imageFor(l) },
        },
      });
    }
    console.log("Test listings ready");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
