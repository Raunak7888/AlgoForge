/* Durable store of generated ForgeCode, keyed by (language, SHA-256 of the normalized code).
 * Redis and the in-memory cache are only a fast layer in front of this table. */
import { prisma, Prisma } from "@algoforge/db";
import type { GenerateForgeOutput } from "@algoforge/contracts";
import { hashNormalizedCode } from "../utils/ai-cache-keys";

const asJson = (value: unknown) => value as unknown as Prisma.InputJsonValue;

/** Stored JSON is data, not trusted: the caller re-validates it before use. */
export interface StoredForge {
  forgeCode: string;
  inputSpec: unknown;
  inputs: unknown;
}

export const forgeCacheRepository = {
  /** Only rows written by the CURRENT prompt version count: an older prompt's answer is regenerated (save() then overwrites the row). */
  async findByHash(language: string, codeHash: string, promptVersion: string): Promise<StoredForge | null> {
    const row = await prisma.forgeCache.findUnique({ where: { language_codeHash: { language, codeHash } } });
    if (!row || row.promptVersion !== promptVersion) return null;
    void prisma.forgeCache
      .update({ where: { id: row.id }, data: { hits: { increment: 1 }, lastUsedAt: new Date() } })
      .catch(() => undefined);
    return { forgeCode: row.forgeCode, inputSpec: row.inputSpec, inputs: row.inputs };
  },

  /** A published catalog algorithm whose display code is this code and that already has ForgeCode. Its default inputs are the inputs. */
  async findInCatalog(language: string, codeHash: string): Promise<StoredForge | null> {
    const rows = await prisma.algorithm.findMany({
      where: { isPublished: true, forgeCode: { not: null } },
      select: { forgeCode: true, inputSpec: true, defaultInputs: true, displayCodes: { where: { language }, select: { code: true } } },
    });
    for (const row of rows) {
      if (!row.forgeCode || row.inputSpec == null || row.defaultInputs == null) continue;
      if (row.displayCodes.some((d) => hashNormalizedCode(d.code) === codeHash)) {
        return { forgeCode: row.forgeCode, inputSpec: row.inputSpec, inputs: row.defaultInputs };
      }
    }
    return null;
  },

  async save(language: string, codeHash: string, output: GenerateForgeOutput, promptVersion: string): Promise<void> {
    const data = { forgeCode: output.forgeCode, inputSpec: asJson(output.inputSpec), inputs: asJson(output.inputs), promptVersion };
    await prisma.forgeCache.upsert({
      where: { language_codeHash: { language, codeHash } },
      create: { language, codeHash, ...data },
      update: { ...data, lastUsedAt: new Date() },
    });
  },
};
