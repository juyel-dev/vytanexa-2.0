/**
 * Read access for agents: an allow-list of entities with an explicit column
 * list each. Personal data is never selected — no donor/patient names or phone
 * numbers, no reviewer/author phones, no IP addresses, no payment references.
 * `detail` adds the heavy fields (bodies, blocks) and is only returned for a
 * single record fetched by id.
 */
import 'server-only';

export type EntityConfig = {
  table: string;
  columns: string;
  detail?: string;
  softDelete: boolean;
  /** PostgREST expressions searched with ilike when `q` is given. */
  search: string[];
  filterable: string[];
  order: string;
};

const NAME_SEARCH = ['slug', 'name_translations->>bn', 'name_translations->>en'];

export const ENTITIES: Record<string, EntityConfig> = {
  doctors: {
    table: 'doctors', softDelete: true, order: 'created_at', search: NAME_SEARCH,
    columns: 'id,slug,name_translations,category_id,degree,registration_no,registration_council,experience_years,expertise_tags,languages,consultation_fee_min,consultation_fee_max,verification_status,is_available,is_featured,featured_priority,rating_avg,rating_count,view_count,created_at,updated_at',
    detail: 'photo_url,bio_translations,treats_conditions,search_aliases,whatsapp_number,chambers(id,chamber_name,location_id,address_line,phone,schedule,consultation_fee,is_primary,is_active)',
    filterable: ['verification_status', 'category_id', 'is_featured', 'is_available'],
  },
  hospitals: {
    table: 'hospitals', softDelete: true, order: 'created_at', search: NAME_SEARCH,
    columns: 'id,slug,name_translations,type,location_id,address_line,phone,has_emergency_dept,verification_status,is_featured,is_trending,featured_priority,rating_avg,rating_count,view_count,created_at,updated_at',
    detail: 'cover_image_url,gallery_images,latitude,longitude,map_link,whatsapp_number,description_translations,services,facility_tags,operating_hours',
    filterable: ['verification_status', 'type', 'location_id', 'is_featured', 'is_trending'],
  },
  categories: {
    table: 'categories', softDelete: true, order: 'display_order', search: NAME_SEARCH,
    columns: 'id,slug,name_translations,icon_key,search_keywords,display_order,is_visible_home,is_active,created_at,updated_at',
    filterable: ['is_active', 'is_visible_home'],
  },
  locations: {
    table: 'locations', softDelete: true, order: 'display_order', search: NAME_SEARCH,
    columns: 'id,parent_id,type,name_translations,slug,latitude,longitude,display_order,is_active,created_at,updated_at',
    filterable: ['type', 'parent_id', 'is_active'],
  },
  articles: {
    table: 'articles', softDelete: true, order: 'created_at', search: ['slug', 'title_translations->>bn', 'title_translations->>en'],
    columns: 'id,slug,title_translations,category,author_name,tags,read_time_minutes,is_published,published_at,view_count,created_at,updated_at',
    detail: 'cover_image_url,body_html,author_doctor_id,meta_title,meta_description',
    filterable: ['is_published', 'category'],
  },
  polls: {
    table: 'polls', softDelete: true, order: 'created_at', search: ['question'],
    columns: 'id,question,total_votes,expires_at,is_active,created_at,updated_at',
    detail: 'poll_options(id,option_text,vote_count,display_order)',
    filterable: ['is_active'],
  },
  ads: {
    table: 'ads', softDelete: true, order: 'created_at', search: ['sponsor_name'],
    columns: 'id,placement,sponsor_name,image_url,target_url,display_order,start_date,end_date,is_active,created_at,updated_at',
    filterable: ['placement', 'is_active'],
  },
  ambulance: {
    table: 'ambulance_services', softDelete: true, order: 'created_at', search: ['name_translations->>bn', 'name_translations->>en'],
    columns: 'id,name_translations,location_id,phone,hospital_id,vehicle_count,is_icu_equipped,per_km_rate,coverage_radius_km,is_24x7,verification_status,is_active,created_at,updated_at',
    filterable: ['verification_status', 'location_id', 'is_active'],
  },
  custom_pages: {
    table: 'custom_pages', softDelete: true, order: 'created_at', search: ['slug', 'title'],
    columns: 'id,slug,title,show_in_menu,menu_order,is_published,created_at,updated_at',
    detail: 'meta_title,meta_description,og_image,menu_icon,blocks',
    filterable: ['is_published', 'show_in_menu'],
  },
  subscription_plans: {
    table: 'subscription_plans', softDelete: false, order: 'created_at', search: [],
    columns: 'id,tier,name_translations,applies_to,price_monthly,price_yearly,benefits,is_active,created_at,updated_at',
    filterable: ['tier', 'applies_to', 'is_active'],
  },
  subscriptions: {
    table: 'subscriptions', softDelete: false, order: 'created_at', search: [],
    columns: 'id,entity_type,entity_id,plan_id,status,started_at,expires_at,auto_renew,created_at,updated_at',
    filterable: ['entity_type', 'entity_id', 'plan_id', 'status'],
  },
  leads: {
    table: 'leads', softDelete: false, order: 'created_at', search: [],
    // Patient name/phone/message are personal data and are not exposed.
    columns: 'id,doctor_id,chamber_id,preferred_time,source,status,contacted_at,created_at,updated_at',
    filterable: ['doctor_id', 'status', 'source'],
  },
  blood_donors: {
    table: 'blood_donors', softDelete: true, order: 'created_at', search: [],
    // Donor name/phone are personal data and are not exposed.
    columns: 'id,blood_group,location_id,last_donated_at,consent_contact,verification_status,created_at,updated_at',
    filterable: ['blood_group', 'location_id', 'verification_status'],
  },
  blood_bank_inventory: {
    table: 'blood_bank_inventory', softDelete: false, order: 'reported_at', search: [],
    // Stock levels only: no personal data. Service-role read, so rows older than 48h (hidden from the public
    // by RLS) are still visible here: compare reported_at before deciding what needs a refresh.
    columns: 'id,hospital_id,blood_group,stock_level,reported_at',
    filterable: ['hospital_id', 'blood_group', 'stock_level'],
  },
  test_catalog: {
    // Lab-test catalog (no personal data). Includes inactive tests so an agent can see what is retired
    // before proposing a create; aliases are the search synonyms the public site matches on.
    table: 'test_catalog', softDelete: false, order: 'display_order', search: ['canonical_key', 'name_translations->>bn', 'name_translations->>en'],
    columns: 'id,canonical_key,name_translations,aliases,category,is_active,is_popular,display_order,created_at,updated_at',
    filterable: ['category', 'is_active', 'is_popular', 'canonical_key'],
  },
  chamber_photos: {
    // Read-only: which recognition photos each chamber has (one per kind). Uploads stay in the admin UI.
    table: 'chamber_photos', softDelete: false, order: 'created_at', search: [],
    columns: 'id,chamber_id,kind,storage_path,created_at',
    filterable: ['chamber_id', 'kind'],
  },
  notifications: {
    table: 'notifications', softDelete: false, order: 'created_at', search: ['title'],
    columns: 'id,type,title,body,target_url,show_as_banner,is_active,expires_at,created_at',
    filterable: ['type', 'is_active'],
  },
  audit_logs: {
    table: 'audit_logs', softDelete: false, order: 'created_at', search: [],
    // before/after snapshots are omitted: they can contain phone numbers etc.
    columns: 'id,admin_id,actor_type,agent_token_id,action,entity_type,entity_id,created_at',
    filterable: ['entity_type', 'entity_id', 'action', 'actor_type', 'admin_id'],
  },
  app_settings: {
    table: 'app_settings', softDelete: false, order: 'updated_at', search: [],
    columns: 'id,app_name,logo_url,favicon_url,theme_colors,homepage_settings,footer_links,social_links,contact_phone,contact_email,contact_whatsapp,default_locale,supported_locales,features,seo_defaults,updated_at',
    filterable: [],
  },
};

/** Strips characters that have meaning inside a PostgREST filter string. */
export function sanitizeSearch(q: string): string {
  return q.replace(/[^\p{L}\p{N} _@.\-]/gu, '').trim().slice(0, 80);
}
