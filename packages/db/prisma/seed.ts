/* Catalog-only seed. Idempotent (upserts by slug). Refuses to run in production.
 * It seeds ONLY categories, algorithms, their display code, tags, lesson content, ForgeCode, inputs and the recorded
 * visualization script. It creates no users, sessions, analyses, chats, shares, usage or audit rows.
 * It also removes what the OLD seed left behind: algorithms and categories that are not in the catalog any more
 * (only seeded ones: algorithms with no author or written by the demo users), the demo users (*.invalid emails)
 * with everything they own, and the seed audit rows. Algorithms created by real admins are never touched. */
import { prisma } from "../src/index";
import { CATALOG, CATEGORIES } from "./catalog";
import { seedCatalog } from "./catalog/seed-catalog";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed: NODE_ENV=production.");
  process.exit(1);
}

async function main() {
  const demoUsers = await prisma.user.findMany({ where: { email: { endsWith: "@example.invalid" } }, select: { id: true } });
  const demoIds = demoUsers.map((u) => u.id);

  await seedCatalog(prisma, CATEGORIES, CATALOG, null);

  const slugs = CATALOG.map((e) => e.slug);
  const staleAlgorithms = await prisma.algorithm.deleteMany({
    where: { slug: { notIn: slugs }, OR: [{ createdById: null }, { createdById: { in: demoIds } }] },
  });

  if (demoIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { id: { startsWith: "seed_audit_" } } });
    await prisma.user.deleteMany({ where: { id: { in: demoIds } } });
  }

  const staleCategories = await prisma.category.deleteMany({
    where: { id: { notIn: CATEGORIES.map((c) => c.id) }, algorithms: { none: {} } },
  });
  const staleTags = await prisma.tag.deleteMany({ where: { algorithms: { none: {} } } });

  console.log(`Seeded ${CATEGORIES.length} categories and ${CATALOG.length} algorithms.`);
  console.log(`Removed: ${staleAlgorithms.count} old algorithms, ${demoIds.length} demo users, ${staleCategories.count} old categories, ${staleTags.count} unused tags.`);
  console.log(
    `TOTALS categories=${await prisma.category.count()} algorithms=${await prisma.algorithm.count()} published=${await prisma.algorithm.count({ where: { isPublished: true } })} displayCodes=${await prisma.displayCode.count()} tags=${await prisma.tag.count()}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
