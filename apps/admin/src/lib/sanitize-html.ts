import 'server-only';
import { sanitizeContentHtml } from './sanitize-core.ts';

export { sanitizeContentHtml };

/**
 * `custom_pages.blocks` is a loosely-typed JSONB array
 * (`z.record(z.unknown())[]` in validations/custom-pages.ts) — only
 * the `rich_text` block type carries raw HTML (`content_html`,
 * confirmed against `PageBuilder.tsx` / `StaticBlocks.tsx`). Every
 * other block type (hero, image, cta_banner, faq_accordion,
 * doctor_grid, hospital_grid, poll, qa_embed, report_form, spacer)
 * stores structured fields, not HTML — left untouched.
 */
export function sanitizeCustomPageBlocks(blocks: unknown[]): unknown[] {
  return blocks.map((block) => {
    if (
      block &&
      typeof block === 'object' &&
      (block as Record<string, unknown>).type === 'rich_text' &&
      typeof (block as Record<string, unknown>).content_html === 'string'
    ) {
      return {
        ...(block as Record<string, unknown>),
        content_html: sanitizeContentHtml((block as Record<string, unknown>).content_html as string),
      };
    }
    return block;
  });
}
