import { z } from 'zod';

export const generalSettingsSchema = z.object({
  app_name: z.string().trim().min(1).optional(),
  default_locale: z.string().trim().min(2).max(5).optional(),
  supported_locales: z.array(z.string().trim().min(2).max(5)).min(1).optional(),
  seo_defaults: z
    .object({
      title: z.string().trim().optional().default(''),
      description: z.string().trim().optional().default(''),
      og_image: z.string().trim().optional().default(''),
    })
    .optional(),
});

const footerLinkSchema = z.object({ label: z.string().trim().min(1), href: z.string().trim().min(1) });

export const footerSettingsSchema = z.object({
  footer_links: z.array(footerLinkSchema).max(20).optional(),
  social_links: z
    .object({
      facebook: z.string().trim().optional().default(''),
      instagram: z.string().trim().optional().default(''),
      twitter: z.string().trim().optional().default(''),
      youtube: z.string().trim().optional().default(''),
    })
    .optional(),
  contact_phone: z.string().trim().nullable().optional(),
  contact_email: z.string().trim().nullable().optional(),
  contact_whatsapp: z.string().trim().nullable().optional(),
  // No default: an omitted tagline must leave the stored one untouched.
  tagline: z.string().trim().optional(),
});

export const themeSettingsSchema = z.object({
  logo_url: z.string().trim().nullable().optional(),
  favicon_url: z.string().trim().nullable().optional(),
});
