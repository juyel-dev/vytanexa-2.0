/**
 * Firestore Spark Data Model & Relational Table Mapping for Vytanexa.
 *
 * All ~55 relational tables and 3 views from Supabase map here with read-budget
 * discipline:
 * - Static catalogs (`locations`, `categories`, `app_settings`, `symptom_categories`,
 *   `subscription_plans`, `custom_pages`, `ads`) are cached in-memory with a short TTL
 *   on top of Firestore IndexedDB persistence.
 * - `blood_donors` (public summary) never returns `phone`; phone numbers live in
 *   `blood_donor_contacts` behind authenticated, rate-limited `get_donor_phone`.
 * - PII/health fields are stripped from `analytics_events` and `audit_logs` (DPDP Act 2023).
 */

export const COLLECTION_MAP: Record<string, string> = {
  // Core & CMS
  locations: 'locations',
  location_paths: 'locations', // Computed view from `locations`
  app_settings: 'app_settings',
  custom_pages: 'custom_pages',
  page_submissions: 'page_submissions',
  ads: 'ads',

  // Directory & Catalog
  categories: 'categories',
  doctors: 'doctors',
  chambers: 'chambers',
  chamber_photos: 'chamber_photos',
  doctor_hospital_links: 'doctor_hospital_links',
  hospitals: 'hospitals',
  test_catalog: 'test_catalog',
  symptoms: 'symptoms',
  symptom_categories: 'symptom_categories',
  ambulance_services: 'ambulance_services',
  public_entity_tiers: 'public_entity_tiers',
  rating_seed_backup: 'rating_seed_backup',

  // Doctor Portal & Billing
  doctor_accounts: 'doctor_accounts',
  doctor_claims: 'doctor_claims',
  doctor_claim_invites: 'doctor_claim_invites',
  doctor_photo_submissions: 'doctor_photo_submissions',
  doctor_profile_revisions: 'doctor_profile_revisions',
  subscription_plans: 'subscription_plans',
  subscriptions: 'subscriptions',

  // Blood Service (PII split)
  blood_donors: 'blood_donors',
  public_blood_donors: 'blood_donors', // View projecting without phone
  blood_donor_contacts: 'blood_donor_contacts',
  blood_bank_inventory: 'blood_bank_inventory',

  // Community & Engagement
  reviews: 'reviews',
  leads: 'leads',
  questions: 'questions',
  question_upvotes: 'question_upvotes',
  answers: 'answers',
  polls: 'polls',
  poll_options: 'poll_options',
  poll_votes: 'poll_votes',
  articles: 'articles',

  // Notifications & Push
  notifications: 'notifications',
  notification_reads: 'notification_reads',
  push_subscriptions: 'push_subscriptions',
  push_deliveries: 'push_deliveries',

  // Users, Admin & System
  users: 'users',
  user_favorites: 'user_favorites',
  admin_users: 'admin_users',
  data_reports: 'data_reports',
  analytics_events: 'analytics_events',
  audit_logs: 'audit_logs',
  rate_limit_events: 'rate_limit_events',

  // Agent / MCP & OAuth
  agent_actions: 'agent_actions',
  agent_grants: 'agent_grants',
  agent_suggestions: 'agent_suggestions',
  agent_tokens: 'agent_tokens',
  agent_usage: 'agent_usage',
  oauth_auth_requests: 'oauth_auth_requests',
  oauth_clients: 'oauth_clients',
  oauth_codes: 'oauth_codes',
  oauth_grants: 'oauth_grants',
  oauth_tokens: 'oauth_tokens',
};

export const CONFIG_CACHE_TABLES = new Set([
  'locations',
  'location_paths',
  'app_settings',
  'categories',
  'custom_pages',
  'subscription_plans',
  'symptom_categories',
  'ads',
]);

export function resolveCollectionName(table: string): string {
  return COLLECTION_MAP[table] ?? table;
}

/** Strips PII keys before persisting telemetry/audit rows (DPDP Act 2023). */
export function scrubDpdbMetadata(
  value: Record<string, unknown> | null | undefined
): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {};
  const blocked = new Set([
    'phone',
    'patient_phone',
    'patient_name',
    'whatsapp_number',
    'email',
    'donor_phone',
  ]);
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (blocked.has(k.toLowerCase())) continue;
    clean[k] = v;
  }
  return clean;
}

/** Builds lowercase search tokens from multilingual directory records for bounded queries. */
export function buildSearchTokens(record: Record<string, unknown>): string[] {
  const tokens = new Set<string>();
  const addText = (text: unknown) => {
    if (typeof text !== 'string') return;
    for (const part of text.toLowerCase().split(/[\s,./\-_()]+/)) {
      const t = part.trim();
      if (t.length >= 2) tokens.add(t);
    }
  };
  const addTranslations = (obj: unknown) => {
    if (!obj || typeof obj !== 'object') return;
    for (const val of Object.values(obj as Record<string, unknown>)) {
      addText(val);
    }
  };

  addText(record.slug);
  addTranslations(record.name_translations);
  addTranslations(record.title_translations);
  addTranslations(record.qualification_translations);
  addTranslations(record.specialization_translations);

  return Array.from(tokens).slice(0, 40);
}
