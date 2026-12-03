/* R10-MANAGED: published learning paths. Only published paths, and only their published algorithms, ever leave this file. */
import { prisma } from "@algoforge/db";

const algorithmSelect = {
  id: true,
  slug: true,
  name: true,
  description: true,
  categoryId: true,
  category: { select: { label: true } },
  difficulty: true,
  timeBest: true,
  timeAverage: true,
  timeWorst: true,
  spaceComplexity: true,
  tags: { select: { tag: { select: { id: true, label: true } } } },
} as const;

const pathSelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  updatedAt: true,
  items: {
    where: { algorithm: { isPublished: true } },
    orderBy: { position: "asc" },
    select: { position: true, note: true, algorithm: { select: algorithmSelect } },
  },
} as const;

export type PathRow = Awaited<ReturnType<typeof pathsRepository.findPublished>>[number];

export const pathsRepository = {
  findPublished() {
    return prisma.learningPath.findMany({
      where: { isPublished: true },
      orderBy: [{ sortOrder: "asc" }, { slug: "asc" }],
      select: pathSelect,
    });
  },

  findPublishedBySlug(slug: string) {
    return prisma.learningPath.findFirst({ where: { slug, isPublished: true }, select: pathSelect });
  },
};
