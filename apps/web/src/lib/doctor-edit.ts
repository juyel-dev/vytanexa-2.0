/**
 * Doctor self-edit helpers (pure, no I/O). They turn the editor form state into the
 * minimal payload for `doctor_update_profile` / `doctor_save_chamber`, validate it before the
 * round trip, and map database exception messages to i18n keys under `doctorPortal.editErrors`.
 */

export const EDIT_LOCALES = ['en', 'bn', 'hi'] as const;
export type EditLocale = (typeof EDIT_LOCALES)[number];
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];
export type Slot = { day: Day; open: string; close: string };

export type DoctorEditData = {
  id: string;
  slug: string;
  name_translations: Record<string, string>;
  bio_translations: Record<string, string>;
  photo_url: string | null;
  category_id: string | null;
  degree: string[];
  expertise_tags: string[];
  treats_conditions: string[];
  languages: string[];
  experience_years: number | null;
  whatsapp_number: string | null;
  registration_no: string | null;
  registration_council: string | null;
  verification_status: 'pending' | 'verified' | 'rejected' | 'suspended';
  registration_unverified: boolean;
  hidden_by_doctor: boolean;
};

export type ChamberEditData = {
  id: string;
  chamber_name: string;
  location_id: string;
  address_line: string;
  phone: string | null;
  whatsapp_number: string | null;
  map_link: string | null;
  consultation_fee: number | null;
  schedule: Slot[] | null;
  is_primary: boolean;
  is_active: boolean;
};

export type EditErrorKey =
  | 'generic'
  | 'signedOut'
  | 'noProfile'
  | 'invalidName'
  | 'invalidBio'
  | 'invalidList'
  | 'invalidExperience'
  | 'invalidCategory'
  | 'invalidPhone'
  | 'invalidRegistration'
  | 'invalidChamber'
  | 'invalidLocation'
  | 'invalidSchedule'
  | 'invalidFee'
  | 'invalidMapLink'
  | 'invalidCoordinates'
  | 'tooManyChambers'
  | 'chamberNotFound'
  | 'missingRequired'
  | 'nameRequired'
  | 'experienceInvalid'
  | 'registrationInvalid';

const ERROR_MAP: Record<string, EditErrorKey> = {
  not_authenticated: 'signedOut',
  no_doctor_profile: 'noProfile',
  invalid_name_translations: 'invalidName',
  invalid_bio_translations: 'invalidBio',
  invalid_degree: 'invalidList',
  invalid_expertise_tags: 'invalidList',
  invalid_treats_conditions: 'invalidList',
  invalid_languages: 'invalidList',
  invalid_experience_years: 'invalidExperience',
  invalid_category_id: 'invalidCategory',
  invalid_whatsapp_number: 'invalidPhone',
  invalid_phone: 'invalidPhone',
  invalid_registration_no: 'invalidRegistration',
  invalid_registration_council: 'invalidRegistration',
  invalid_chamber_name: 'invalidChamber',
  invalid_address_line: 'invalidChamber',
  invalid_location_id: 'invalidLocation',
  invalid_schedule: 'invalidSchedule',
  invalid_consultation_fee: 'invalidFee',
  invalid_map_link: 'invalidMapLink',
  invalid_coordinates: 'invalidCoordinates',
  too_many_chambers: 'tooManyChambers',
  chamber_not_found: 'chamberNotFound',
  missing_required: 'missingRequired',
};

export function editErrorKey(message: string | undefined): EditErrorKey {
  return ERROR_MAP[(message ?? '').trim()] ?? 'generic';
}

/** "MBBS, MD" or one per line -> ['MBBS', 'MD'] (trimmed, no empties, no duplicates). */
export function parseList(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(/[,\n]/)) {
    const v = part.trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

export function listToText(list: string[] | null | undefined): string {
  return (list ?? []).join(', ');
}

export type ProfileDraft = {
  names: Record<EditLocale, string>;
  bios: Record<EditLocale, string>;
  categoryId: string;
  degree: string;
  experience: string;
  languages: string;
  expertise: string;
  conditions: string;
  whatsapp: string;
  registrationNo: string;
  registrationCouncil: string;
};

function perLocale(source: Record<string, string>): Record<EditLocale, string> {
  return { en: source.en ?? '', bn: source.bn ?? '', hi: source.hi ?? '' };
}

export function draftFromProfile(p: DoctorEditData): ProfileDraft {
  return {
    names: perLocale(p.name_translations),
    bios: perLocale(p.bio_translations),
    categoryId: p.category_id ?? '',
    degree: listToText(p.degree),
    experience: p.experience_years === null ? '' : String(p.experience_years),
    languages: listToText(p.languages),
    expertise: listToText(p.expertise_tags),
    conditions: listToText(p.treats_conditions),
    whatsapp: p.whatsapp_number ?? '',
    registrationNo: p.registration_no ?? '',
    registrationCouncil: p.registration_council ?? '',
  };
}

export function validateDraft(d: ProfileDraft): EditErrorKey | null {
  if (!d.names.en.trim()) return 'nameRequired';
  const exp = d.experience.trim();
  if (exp && !(/^\d{1,2}$/.test(exp) && Number(exp) <= 80)) return 'experienceInvalid';
  const reg = d.registrationNo.trim();
  if (reg && (reg.length < 3 || reg.length > 60)) return 'registrationInvalid';
  return null;
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function changedLocales(draft: Record<EditLocale, string>, original: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const l of EDIT_LOCALES) {
    const next = draft[l].trim();
    if (next !== (original[l] ?? '')) out[l] = next;
  }
  return out;
}

/** Only the fields that differ from the saved profile, in the shape `doctor_update_profile` expects. */
export function diffProfile(p: DoctorEditData, d: ProfileDraft): Record<string, unknown> {
  const changes: Record<string, unknown> = {};

  const names = changedLocales(d.names, p.name_translations);
  if (Object.keys(names).length) changes.name_translations = names;
  const bios = changedLocales(d.bios, p.bio_translations);
  if (Object.keys(bios).length) changes.bio_translations = bios;

  if (d.categoryId && d.categoryId !== (p.category_id ?? '')) changes.category_id = d.categoryId;

  const lists: [string, string, string[]][] = [
    ['degree', d.degree, p.degree],
    ['languages', d.languages, p.languages],
    ['expertise_tags', d.expertise, p.expertise_tags],
    ['treats_conditions', d.conditions, p.treats_conditions],
  ];
  for (const [key, text, original] of lists) {
    const next = parseList(text);
    if (!sameList(next, original)) changes[key] = next;
  }

  const exp = d.experience.trim();
  const nextExp = exp === '' ? null : Number(exp);
  if (nextExp !== p.experience_years) changes.experience_years = nextExp;

  const wa = d.whatsapp.trim() || null;
  if (wa !== (p.whatsapp_number ?? null)) changes.whatsapp_number = wa;

  const reg = d.registrationNo.trim();
  if (reg && reg !== (p.registration_no ?? '')) changes.registration_no = reg;
  const council = d.registrationCouncil.trim() || null;
  if (council !== (p.registration_council ?? null)) changes.registration_council = council;

  return changes;
}

/** True when saving this draft would remove the Verified badge (registration number or council changed). */
export function changesRegistration(changes: Record<string, unknown>): boolean {
  return 'registration_no' in changes || 'registration_council' in changes;
}

export type ChamberDraft = {
  name: string;
  locationId: string;
  address: string;
  phone: string;
  whatsapp: string;
  fee: string;
  mapLink: string;
  isPrimary: boolean;
  isActive: boolean;
  slots: Slot[];
};

export function emptyChamberDraft(isFirst: boolean): ChamberDraft {
  return {
    name: '',
    locationId: '',
    address: '',
    phone: '',
    whatsapp: '',
    fee: '',
    mapLink: '',
    isPrimary: isFirst,
    isActive: true,
    slots: [],
  };
}

export function draftFromChamber(c: ChamberEditData): ChamberDraft {
  return {
    name: c.chamber_name,
    locationId: c.location_id,
    address: c.address_line,
    phone: c.phone ?? '',
    whatsapp: c.whatsapp_number ?? '',
    fee: c.consultation_fee === null ? '' : String(c.consultation_fee),
    mapLink: c.map_link ?? '',
    isPrimary: c.is_primary,
    isActive: c.is_active,
    slots: (c.schedule ?? []).map((s) => ({ day: s.day, open: s.open, close: s.close })),
  };
}

export function validateChamber(d: ChamberDraft): EditErrorKey | null {
  if (!d.name.trim() || !d.locationId || !d.address.trim()) return 'missingRequired';
  const fee = d.fee.trim();
  if (fee && !/^\d{1,6}(\.\d{1,2})?$/.test(fee)) return 'invalidFee';
  for (const s of d.slots) {
    if (!s.open || !s.close || s.open >= s.close) return 'invalidSchedule';
  }
  return null;
}

/** Full payload for `doctor_save_chamber` (the function ignores values that did not change). */
export function chamberPayload(d: ChamberDraft): Record<string, unknown> {
  const fee = d.fee.trim();
  return {
    chamber_name: d.name.trim(),
    location_id: d.locationId,
    address_line: d.address.trim(),
    phone: d.phone.trim() || null,
    whatsapp_number: d.whatsapp.trim() || null,
    map_link: d.mapLink.trim() || null,
    consultation_fee: fee === '' ? null : Number(fee),
    schedule: d.slots.map((s) => ({ day: s.day, open: s.open, close: s.close })),
    is_primary: d.isPrimary,
    is_active: d.isActive,
  };
}
