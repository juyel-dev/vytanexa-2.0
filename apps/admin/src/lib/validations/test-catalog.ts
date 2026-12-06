import { z } from 'zod';
import {
  CANONICAL_KEY_RE,
  MAX_ALIASES,
  MAX_ALIAS_LENGTH,
  MAX_CATEGORY,
  MAX_DISPLAY_ORDER,
  MAX_NAME,
  normalizeAliases,
} from '../test-catalog.ts';

const name = (required: boolean) =>
  z.string().trim().max(MAX_NAME, `সর্বোচ্চ ${MAX_NAME} অক্ষর`).pipe(required ? z.string().min(1, 'বাংলা নাম বাধ্যতামূলক') : z.string());

export const nameTranslations = z.object({ bn: name(true), en: name(false).default(''), hi: name(false).default('') });

const aliases = z
  .array(z.string().trim().max(MAX_ALIAS_LENGTH, `প্রতিটি অ্যালিয়াস সর্বোচ্চ ${MAX_ALIAS_LENGTH} অক্ষর`))
  .max(MAX_ALIASES * 3)
  .transform((list) => normalizeAliases(list))
  .refine((list) => list.length <= MAX_ALIASES, `সর্বোচ্চ ${MAX_ALIASES}টি অ্যালিয়াস`);

const category = z.string().trim().max(MAX_CATEGORY, `ক্যাটাগরি সর্বোচ্চ ${MAX_CATEGORY} অক্ষর`);
const displayOrder = z.number().int('ক্রম পূর্ণসংখ্যা হতে হবে').min(0).max(MAX_DISPLAY_ORDER);

export const testCreateSchema = z.object({
  canonical_key: z.string().trim().regex(CANONICAL_KEY_RE, 'canonical_key: a-z, 0-9, _ only (max 60)'),
  name_translations: nameTranslations,
  aliases: aliases.optional().default([]),
  category: category.optional().default(''),
  is_popular: z.boolean().optional().default(false),
  display_order: displayOrder.optional().default(0),
});

/** `canonical_key` is deliberately not editable: hospital services reference it. */
export const testUpdateSchema = z
  .object({
    name_translations: nameTranslations,
    aliases,
    category,
    is_active: z.boolean(),
    is_popular: z.boolean(),
    display_order: displayOrder,
  })
  .partial()
  .strict();
