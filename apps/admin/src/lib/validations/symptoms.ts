import { z } from 'zod';
import { MAX_CATEGORY_LINKS, MAX_ITEMS, cleanItemList, coverImageProblem } from '../symptoms.ts';

export const MAX_TITLE = 200;
export const MAX_DESCRIPTION = 5000;
export const MAX_LIST_ITEM = 500;
export const MAX_SLUG = 80;
export const MAX_DISPLAY_ORDER = 100000;

const text = (max: number) => z.string().trim().max(max, `সর্বোচ্চ ${max} অক্ষর`).default('');
const localized = (max: number) => z.object({ bn: text(max), en: text(max), hi: text(max) });

const title = localized(MAX_TITLE).refine((v) => v.bn.length > 0, { message: 'বাংলা শিরোনাম বাধ্যতামূলক' });
const itemList = z
  .array(localized(MAX_LIST_ITEM))
  .max(MAX_ITEMS, `সর্বোচ্চ ${MAX_ITEMS}টি আইটেম`)
  .transform((items) => cleanItemList(items));

const cover = z
  .string()
  .trim()
  .max(2048, 'কভার ছবির URL খুব বড়')
  .nullable()
  .superRefine((v, ctx) => {
    const problem = v ? coverImageProblem(v) : null;
    if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
  });

const shape = {
  slug: z.string().trim().max(MAX_SLUG, `স্লাগ সর্বোচ্চ ${MAX_SLUG} অক্ষর`),
  title_translations: title,
  description_translations: localized(MAX_DESCRIPTION),
  cover_image_url: cover,
  is_emergency: z.boolean(),
  is_active: z.boolean(),
  display_order: z.number().int('ক্রম পূর্ণসংখ্যা হতে হবে').min(0, 'ক্রম ০ বা তার বেশি').max(MAX_DISPLAY_ORDER),
  common_causes_translations: itemList,
  when_to_see_doctor_translations: itemList,
  /** Specialty (categories) links in display order; replaces the whole set. */
  category_ids: z.array(z.string().uuid('অবৈধ বিভাগ')).max(MAX_CATEGORY_LINKS, `সর্বোচ্চ ${MAX_CATEGORY_LINKS}টি বিভাগ`),
};

/** Only the Bengali title is required; the route fills in defaults for the rest. */
export const symptomCreateSchema = z.object(shape).partial({
  slug: true,
  description_translations: true,
  cover_image_url: true,
  is_emergency: true,
  is_active: true,
  display_order: true,
  common_causes_translations: true,
  when_to_see_doctor_translations: true,
  category_ids: true,
});

/** Every field optional; only the ones present are written. */
export const symptomUpdateSchema = z.object(shape).partial();

export type SymptomCreateInput = z.infer<typeof symptomCreateSchema>;
export type SymptomUpdateInput = z.infer<typeof symptomUpdateSchema>;
