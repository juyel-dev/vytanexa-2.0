import sanitizeHtml from 'sanitize-html';

/**
 * TODO.md Phase 8.5 / DEEPDIVE-REFACTOR-PLAN.md finding: `articles.body_html`
 * and `custom_pages` rich_text blocks' `content_html` were rendered on
 * apps/web via `dangerouslySetInnerHTML` with comments claiming
 * "sanitized server-side on write" — but nothing actually ran until
 * this. Admins author raw HTML in a plain `<textarea>`
 * (`ArticleForm.tsx`, `PageBuilder.tsx`) — not exploitable by ordinary
 * users today (only trusted admin/editor accounts can write it), but
 * a real stored-XSS surface the moment an editor account is
 * compromised, so every write path for these two fields must run
 * through here first.
 *
 * Allowlist matches what the two textareas are actually meant to
 * produce (paragraphs, headings, lists, links, images, basic
 * formatting) — mirrors the CSS hooks StaticBlocks.tsx / the article
 * detail page already style (`h2`, `img`, `p`). No `<script>`,
 * `<style>`, `<iframe>`, inline event handlers, or `javascript:` URLs
 * survive.
 */

const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's',
  'h1', 'h2', 'h3', 'h4',
  'ul', 'ol', 'li',
  'a', 'img',
  'blockquote', 'code', 'pre',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
];

const ALLOWED_ATTR = ['href', 'src', 'alt', 'title', 'target', 'rel', 'class'];

/**
 * Pure-JS (htmlparser2) sanitizer. The previous isomorphic-dompurify/jsdom
 * implementation crashed on Vercel (ERR_REQUIRE_ESM from jsdom's
 * html-encoding-sniffer), which made every article / custom-page write fail.
 */
export function sanitizeContentHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: { '*': ALLOWED_ATTR },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    // <script>/<style> content must be dropped, not kept as text.
    nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript'],
    transformTags: {
      // Links opened in a new tab must not get window.opener access.
      a: (tagName, attribs) => (attribs.target === '_blank' ? { tagName, attribs: { ...attribs, rel: 'noopener noreferrer' } } : { tagName, attribs }),
    },
  });
}
