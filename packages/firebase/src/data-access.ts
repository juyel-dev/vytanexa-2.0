import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
  writeBatch,
  type QueryConstraint,
} from 'firebase/firestore';
import { db } from './index';
import { trackFirestoreReads } from './read-counter';
import {
  buildSearchTokens,
  CONFIG_CACHE_TABLES,
  resolveCollectionName,
  scrubDpdbMetadata,
} from './schema';
import { executeFirestoreRpc, type RpcContext } from './rpc';

type Row = Record<string, unknown>;

type FilterOp =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'like'
  | 'ilike'
  | 'is'
  | 'in'
  | 'contains'
  | 'containedBy'
  | 'overlaps'
  | 'textSearch';

type Filter = {
  col: string;
  op: FilterOp;
  val: unknown;
  negate?: boolean;
};

type OrderSpec = {
  col: string;
  ascending: boolean;
  nullsFirst?: boolean;
};

type SelectOptions = {
  count?: 'exact' | 'planned' | 'estimated';
  head?: boolean;
};

type QueryResult<T = Row[]> = {
  data: T | null;
  error: { message: string; code?: string } | null;
  count?: number | null;
  status?: number;
  statusText?: string;
};

// In-memory TTL cache for static catalog/config collections (locations, categories, app_settings, etc.)
const CONFIG_TTL_MS = 5 * 60_000;
const configCache = new Map<string, { rows: Row[]; expiresAt: number }>();

const DEFAULT_BOUNDED_LIMIT = 50;
const MAX_BOUNDED_LIMIT = 200;

function invalidateConfigCache(table: string) {
  const col = resolveCollectionName(table);
  configCache.delete(col);
}

function isPermissionDenied(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string } | null)?.code;
  return (
    code === 'permission-denied' ||
    msg.includes('Missing or insufficient permissions') ||
    msg.includes('permission-denied')
  );
}

function getNestedValue(row: Row, path: string): unknown {
  if (!path.includes('.')) return row[path];
  const parts = path.split('.');
  let cur: unknown = row;
  for (const part of parts) {
    if (cur == null) return undefined;
    if (Array.isArray(cur)) {
      cur = cur.map((item) =>
        item && typeof item === 'object' ? (item as Row)[part] : undefined
      );
    } else if (typeof cur === 'object') {
      cur = (cur as Row)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

function matchesSingleFilter(row: Row, f: Filter): boolean {
  const raw = getNestedValue(row, f.col);
  const check = (): boolean => {
    if (Array.isArray(raw) && f.op !== 'contains' && f.op !== 'overlaps' && f.op !== 'containedBy') {
      return raw.some((item) => matchesValue(item, f.op, f.val));
    }
    return matchesValue(raw, f.op, f.val);
  };
  const ok = check();
  return f.negate ? !ok : ok;
}

function matchesValue(raw: unknown, op: FilterOp, val: unknown): boolean {
  switch (op) {
    case 'eq':
      return raw === val;
    case 'neq':
      return raw !== val;
    case 'is':
      if (val === null) return raw == null;
      return raw === val;
    case 'gt':
      return raw != null && val != null && (raw as number | string) > (val as number | string);
    case 'gte':
      return raw != null && val != null && (raw as number | string) >= (val as number | string);
    case 'lt':
      return raw != null && val != null && (raw as number | string) < (val as number | string);
    case 'lte':
      return raw != null && val != null && (raw as number | string) <= (val as number | string);
    case 'in':
      return Array.isArray(val) && val.includes(raw);
    case 'like':
    case 'ilike': {
      if (typeof raw !== 'string' || typeof val !== 'string') return false;
      const needle = val.replace(/^%+|%+$/g, '');
      const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*');
      const flags = op === 'ilike' ? 'i' : '';
      return new RegExp(escaped, flags).test(raw);
    }
    case 'overlaps': {
      if (!Array.isArray(raw) || !Array.isArray(val)) return false;
      return val.some((v) => raw.includes(v));
    }
    case 'contains': {
      if (Array.isArray(raw) && Array.isArray(val)) {
        return val.every((v) => raw.includes(v));
      }
      if (raw && typeof raw === 'object' && val && typeof val === 'object') {
        return Object.entries(val as Row).every(([k, v]) => (raw as Row)[k] === v);
      }
      return false;
    }
    case 'containedBy': {
      if (!Array.isArray(raw) || !Array.isArray(val)) return false;
      return raw.every((v) => val.includes(v));
    }
    case 'textSearch': {
      const needle = String(val ?? '').toLowerCase();
      return JSON.stringify(raw ?? '').toLowerCase().includes(needle);
    }
    default:
      return true;
  }
}

function parseOrExpr(expr: string): Filter[] {
  const parts: Filter[] = [];
  for (const segment of expr.split(',')) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    const dot1 = trimmed.indexOf('.');
    if (dot1 < 0) continue;
    const col = trimmed.slice(0, dot1);
    const rest = trimmed.slice(dot1 + 1);
    const dot2 = rest.indexOf('.');
    if (dot2 < 0) continue;
    const opRaw = rest.slice(0, dot2);
    const valRaw = rest.slice(dot2 + 1);
    const val =
      valRaw === 'null'
        ? null
        : valRaw === 'true'
          ? true
          : valRaw === 'false'
            ? false
            : valRaw;
    if (
      opRaw === 'eq' ||
      opRaw === 'neq' ||
      opRaw === 'ilike' ||
      opRaw === 'like' ||
      opRaw === 'is' ||
      opRaw === 'gt' ||
      opRaw === 'gte' ||
      opRaw === 'lt' ||
      opRaw === 'lte'
    ) {
      parts.push({ col, op: opRaw, val });
    }
  }
  return parts;
}

function computeLocationPaths(locations: Row[]): Row[] {
  const byId = new Map<string, Row>();
  for (const loc of locations) {
    if (typeof loc.id === 'string') byId.set(loc.id, loc);
  }
  return locations.map((loc) => {
    const pathIds: string[] = [];
    let cur: Row | undefined = loc;
    const guard = new Set<string>();
    while (cur && typeof cur.id === 'string' && !guard.has(cur.id)) {
      guard.add(cur.id);
      pathIds.unshift(cur.id);
      cur = typeof cur.parent_id === 'string' ? byId.get(cur.parent_id) : undefined;
    }
    return {
      ...loc,
      path_ids: pathIds,
      depth: Math.max(0, pathIds.length - 1),
    };
  });
}

function stripPublicDonorPii(table: string, row: Row, isAdmin?: boolean): Row {
  if ((table === 'blood_donors' || table === 'public_blood_donors') && !isAdmin) {
    const rest = { ...row };
    delete rest.phone;
    return rest;
  }
  return row;
}

async function fetchCollectionBounded(
  colName: string,
  table: string,
  filters: Filter[],
  maxDocs: number
): Promise<Row[]> {
  // Fast path: direct document read when filtering by unique ID
  const idEq = filters.find((f) => f.col === 'id' && f.op === 'eq' && !f.negate);
  if (idEq && typeof idEq.val === 'string' && idEq.val.trim()) {
    try {
      const snap = await getDoc(doc(db, colName, idEq.val.trim()));
      trackFirestoreReads(1, `get:${table}`);
      if (!snap.exists()) return [];
      return [{ id: snap.id, ...snap.data() }];
    } catch (err) {
      if (isPermissionDenied(err)) return [];
      throw err;
    }
  }

  // Config cache path (static catalogs: locations, categories, app_settings, etc.)
  const isConfig = CONFIG_CACHE_TABLES.has(table);
  if (isConfig) {
    const cached = configCache.get(colName);
    if (cached && cached.expiresAt > Date.now()) {
      return table === 'location_paths' ? computeLocationPaths(cached.rows) : cached.rows;
    }
  }

  const boundedLimit = isConfig
    ? MAX_BOUNDED_LIMIT
    : Math.min(Math.max(maxDocs, 1), MAX_BOUNDED_LIMIT);

  // Push down at most 2 simple equality/comparison clauses to Firestore
  const constraints: QueryConstraint[] = [];
  for (const f of filters) {
    if (f.negate || f.col.includes('.')) continue;
    if (f.op === 'eq' && f.val !== undefined) {
      constraints.push(where(f.col, '==', f.val));
    } else if (f.op === 'is' && f.val === null) {
      constraints.push(where(f.col, '==', null));
    }
    if (constraints.length >= 2) break;
  }
  constraints.push(limit(boundedLimit));

  try {
    const q = query(collection(db, colName), ...constraints);
    const snap = await getDocs(q);
    trackFirestoreReads(snap.size, `list:${table}`);
    const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Row);

    if (isConfig && constraints.length === 1) {
      configCache.set(colName, {
        rows,
        expiresAt: Date.now() + CONFIG_TTL_MS,
      });
    }

    return table === 'location_paths' ? computeLocationPaths(rows) : rows;
  } catch (err) {
    if (isPermissionDenied(err)) {
      if (process.env.NODE_ENV === 'development') {
        console.warn(`[Firestore] Read skipped on "${table}" pending security rules deployment.`);
      }
      return [];
    }
    throw err;
  }
}

async function hydrateRelations(rows: Row[], selectCols: string): Promise<Row[]> {
  if (rows.length === 0) return rows;
  const needsCategories = selectCols.includes('categories');
  const needsChambers = selectCols.includes('chambers');
  const needsHospitals =
    selectCols.includes('hospitals') || selectCols.includes('doctor_hospital_links');
  const needsLocations = selectCols.includes('locations');

  let catMap: Map<string, Row> | null = null;
  if (needsCategories && rows.some((r) => !r.categories && r.category_id)) {
    const cats = await fetchCollectionBounded('categories', 'categories', [], MAX_BOUNDED_LIMIT);
    catMap = new Map(cats.map((c) => [String(c.id), c]));
  }

  let locMap: Map<string, Row> | null = null;
  if (needsLocations && rows.some((r) => !r.locations && r.location_id)) {
    const locs = await fetchCollectionBounded('locations', 'locations', [], MAX_BOUNDED_LIMIT);
    locMap = new Map(locs.map((l) => [String(l.id), l]));
  }

  let chambersByDoctor: Map<string, Row[]> | null = null;
  if (needsChambers && rows.some((r) => !Array.isArray(r.chambers))) {
    const docIds = rows.map((r) => String(r.id)).slice(0, 30);
    if (docIds.length > 0) {
      const chRows = await fetchCollectionBounded(
        'chambers',
        'chambers',
        [{ col: 'doctor_id', op: 'in', val: docIds }],
        50
      );
      chambersByDoctor = new Map();
      for (const ch of chRows) {
        const key = String(ch.doctor_id ?? '');
        const list = chambersByDoctor.get(key) ?? [];
        list.push({ ...ch, chamber_photos: ch.chamber_photos ?? [] });
        chambersByDoctor.set(key, list);
      }
    }
  }

  return rows.map((r) => {
    const out = { ...r };
    if (needsCategories && !out.categories && out.category_id && catMap) {
      out.categories = catMap.get(String(out.category_id)) ?? null;
    }
    if (needsLocations && !out.locations && out.location_id && locMap) {
      out.locations = locMap.get(String(out.location_id)) ?? null;
    }
    if (needsChambers && !Array.isArray(out.chambers)) {
      out.chambers = chambersByDoctor?.get(String(out.id)) ?? [];
    }
    if (needsHospitals && !Array.isArray(out.doctor_hospital_links)) {
      out.doctor_hospital_links = out.doctor_hospital_links ?? [];
    }
    return out;
  });
}

function applyOrdering(rows: Row[], orders: OrderSpec[]): Row[] {
  if (orders.length === 0) return rows;
  return [...rows].sort((a, b) => {
    for (const o of orders) {
      const av = getNestedValue(a, o.col);
      const bv = getNestedValue(b, o.col);
      if (av == null && bv == null) continue;
      if (av == null) return o.nullsFirst ? -1 : 1;
      if (bv == null) return o.nullsFirst ? 1 : -1;
      if (av < bv) return o.ascending ? -1 : 1;
      if (av > bv) return o.ascending ? 1 : -1;
    }
    return 0;
  });
}

class FirestoreQueryBuilder {
  private mode: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private selectCols = '*';
  private selectOpts: SelectOptions = {};
  private payload: Row | Row[] | null = null;
  private upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  private filters: Filter[] = [];
  private orGroups: Filter[][] = [];
  private orders: OrderSpec[] = [];
  private limitVal: number | null = null;
  private rangeVal: [number, number] | null = null;
  private singleMode: 'none' | 'single' | 'maybe' = 'none';

  constructor(
    private readonly table: string,
    private readonly ctx: RpcContext
  ) {}

  select(columns = '*', options: SelectOptions = {}) {
    this.selectCols = columns;
    this.selectOpts = options;
    return this;
  }

  insert(rows: Row | Row[]) {
    this.mode = 'insert';
    this.payload = rows;
    return this;
  }

  update(patch: Row) {
    this.mode = 'update';
    this.payload = patch;
    return this;
  }

  upsert(rows: Row | Row[], options: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
    this.mode = 'upsert';
    this.payload = rows;
    this.upsertOpts = options;
    return this;
  }

  delete() {
    this.mode = 'delete';
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push({ col, op: 'eq', val });
    return this;
  }

  neq(col: string, val: unknown) {
    this.filters.push({ col, op: 'neq', val });
    return this;
  }

  gt(col: string, val: unknown) {
    this.filters.push({ col, op: 'gt', val });
    return this;
  }

  gte(col: string, val: unknown) {
    this.filters.push({ col, op: 'gte', val });
    return this;
  }

  lt(col: string, val: unknown) {
    this.filters.push({ col, op: 'lt', val });
    return this;
  }

  lte(col: string, val: unknown) {
    this.filters.push({ col, op: 'lte', val });
    return this;
  }

  like(col: string, val: string) {
    this.filters.push({ col, op: 'like', val });
    return this;
  }

  ilike(col: string, val: string) {
    this.filters.push({ col, op: 'ilike', val });
    return this;
  }

  is(col: string, val: unknown) {
    this.filters.push({ col, op: 'is', val });
    return this;
  }

  in(col: string, val: unknown[]) {
    this.filters.push({ col, op: 'in', val });
    return this;
  }

  contains(col: string, val: unknown) {
    this.filters.push({ col, op: 'contains', val });
    return this;
  }

  containedBy(col: string, val: unknown) {
    this.filters.push({ col, op: 'containedBy', val });
    return this;
  }

  overlaps(col: string, val: unknown[]) {
    this.filters.push({ col, op: 'overlaps', val });
    return this;
  }

  textSearch(col: string, val: string) {
    this.filters.push({ col, op: 'textSearch', val });
    return this;
  }

  not(col: string, op: string, val: unknown) {
    this.filters.push({
      col,
      op: (op as FilterOp) || 'eq',
      val,
      negate: true,
    });
    return this;
  }

  filter(col: string, op: string, val: unknown) {
    const cleanOp = op.replace(/^not\./, '') as FilterOp;
    this.filters.push({
      col,
      op: cleanOp,
      val,
      negate: op.startsWith('not.'),
    });
    return this;
  }

  match(criteria: Row) {
    for (const [k, v] of Object.entries(criteria)) {
      this.filters.push({ col: k, op: 'eq', val: v });
    }
    return this;
  }

  or(expr: string) {
    const parsed = parseOrExpr(expr);
    if (parsed.length > 0) this.orGroups.push(parsed);
    return this;
  }

  order(col: string, opts: { ascending?: boolean; nullsFirst?: boolean } = {}) {
    this.orders.push({
      col,
      ascending: opts.ascending !== false,
      nullsFirst: opts.nullsFirst,
    });
    return this;
  }

  limit(n: number) {
    this.limitVal = n;
    return this;
  }

  range(from: number, to: number) {
    this.rangeVal = [from, to];
    return this;
  }

  single() {
    this.singleMode = 'single';
    return this;
  }

  maybeSingle() {
    this.singleMode = 'maybe';
    return this;
  }

  then<TResult1 = QueryResult, TResult2 = never>(
    onfulfilled?: ((value: QueryResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private async execute(): Promise<QueryResult> {
    const colName = resolveCollectionName(this.table);
    const nowIso = new Date().toISOString();

    try {
      // ---------------------------------------------------------------
      // SELECT / HEAD COUNT
      // ---------------------------------------------------------------
      if (this.mode === 'select') {
        if (this.selectOpts.head && this.selectOpts.count === 'exact' && this.filters.length === 0) {
          try {
            const agg = await getCountFromServer(collection(db, colName));
            trackFirestoreReads(1, `count:${this.table}`);
            return { data: null, error: null, count: agg.data().count, status: 200 };
          } catch (err) {
            if (isPermissionDenied(err)) {
              return { data: null, error: null, count: 0, status: 200 };
            }
          }
        }

        const needed = this.rangeVal
          ? this.rangeVal[1] + 1
          : this.limitVal ?? DEFAULT_BOUNDED_LIMIT;
        const fetchLimit = Math.min(Math.max(needed * 2, DEFAULT_BOUNDED_LIMIT), MAX_BOUNDED_LIMIT);

        let rows = await fetchCollectionBounded(colName, this.table, this.filters, fetchLimit);
        rows = await hydrateRelations(rows, this.selectCols);

        // Apply all filters + OR groups
        rows = rows.filter((row) => {
          if (!this.filters.every((f) => matchesSingleFilter(row, f))) return false;
          if (!this.orGroups.every((group) => group.some((f) => matchesSingleFilter(row, f)))) {
            return false;
          }
          return true;
        });

        rows = rows.map((r) => stripPublicDonorPii(this.table, r, this.ctx.isAdmin));
        const totalCount = rows.length;

        if (this.selectOpts.head) {
          return { data: null, error: null, count: totalCount, status: 200 };
        }

        rows = applyOrdering(rows, this.orders);
        if (this.rangeVal) {
          rows = rows.slice(this.rangeVal[0], this.rangeVal[1] + 1);
        } else if (this.limitVal != null) {
          rows = rows.slice(0, this.limitVal);
        }

        if (this.singleMode === 'single') {
          if (rows.length === 0) {
            return {
              data: null,
              error: { message: 'Row not found', code: 'PGRST116' },
              count: 0,
              status: 406,
            };
          }
          return { data: rows[0] as unknown as Row[], error: null, count: totalCount, status: 200 };
        }
        if (this.singleMode === 'maybe') {
          return {
            data: (rows[0] ?? null) as unknown as Row[],
            error: null,
            count: totalCount,
            status: 200,
          };
        }
        return { data: rows, error: null, count: totalCount, status: 200 };
      }

      // ---------------------------------------------------------------
      // INSERT / UPSERT
      // ---------------------------------------------------------------
      if (this.mode === 'insert' || this.mode === 'upsert') {
        const inputRows = Array.isArray(this.payload)
          ? this.payload
          : this.payload
            ? [this.payload]
            : [];
        const batch = writeBatch(db);
        const written: Row[] = [];

        for (const raw of inputRows) {
          let docId = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : '';
          if (!docId && this.mode === 'upsert' && this.upsertOpts.onConflict) {
            const keys = this.upsertOpts.onConflict
              .split(',')
              .map((k) => String(raw[k.trim()] ?? ''))
              .filter(Boolean);
            if (keys.length > 0) {
              docId = keys.join('_').replace(/[^a-zA-Z0-9_-]/g, '_');
            }
          }
          if (!docId) docId = crypto.randomUUID();

          const prepared: Row = {
            ...raw,
            id: docId,
            created_at: raw.created_at ?? nowIso,
            updated_at: nowIso,
          };

          if (this.table === 'analytics_events' || this.table === 'audit_logs') {
            if (prepared.metadata && typeof prepared.metadata === 'object') {
              prepared.metadata = scrubDpdbMetadata(prepared.metadata as Row);
            }
          }
          if (
            this.table === 'doctors' ||
            this.table === 'hospitals' ||
            this.table === 'symptoms' ||
            this.table === 'articles'
          ) {
            prepared.search_tokens = buildSearchTokens(prepared);
          }

          batch.set(doc(db, colName, docId), prepared, {
            merge: this.mode === 'upsert',
          });
          written.push(prepared);
        }

        await batch.commit();
        invalidateConfigCache(this.table);

        if (this.singleMode !== 'none') {
          return { data: (written[0] ?? null) as unknown as Row[], error: null, status: 201 };
        }
        return { data: written, error: null, status: 201 };
      }

      // ---------------------------------------------------------------
      // UPDATE
      // ---------------------------------------------------------------
      if (this.mode === 'update') {
        const patch = (this.payload as Row) ?? {};
        const targets = await fetchCollectionBounded(colName, this.table, this.filters, 50);
        const matched = targets.filter((r) => this.filters.every((f) => matchesSingleFilter(r, f)));
        const batch = writeBatch(db);
        const updated: Row[] = [];

        for (const row of matched) {
          const next = { ...row, ...patch, updated_at: nowIso };
          batch.set(doc(db, colName, String(row.id)), next, { merge: true });
          updated.push(next);
        }
        if (updated.length > 0) {
          await batch.commit();
          invalidateConfigCache(this.table);
        }

        if (this.singleMode !== 'none') {
          return { data: (updated[0] ?? null) as unknown as Row[], error: null, status: 200 };
        }
        return { data: updated, error: null, status: 200 };
      }

      // ---------------------------------------------------------------
      // DELETE
      // ---------------------------------------------------------------
      if (this.mode === 'delete') {
        const targets = await fetchCollectionBounded(colName, this.table, this.filters, 50);
        const matched = targets.filter((r) => this.filters.every((f) => matchesSingleFilter(r, f)));
        const batch = writeBatch(db);
        for (const row of matched) {
          batch.delete(doc(db, colName, String(row.id)));
        }
        if (matched.length > 0) {
          await batch.commit();
          invalidateConfigCache(this.table);
        }
        return { data: matched, error: null, status: 200 };
      }

      return { data: null, error: null, status: 200 };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`Firestore [${this.mode}] on ${this.table} failed:`, msg);
      return {
        data: null,
        error: {
          message: msg,
          code: isPermissionDenied(err) ? 'PERMISSION_DENIED' : 'FIRESTORE_ERROR',
        },
        status: isPermissionDenied(err) ? 403 : 500,
      };
    }
  }
}

/**
 * Unified Firestore Data Access Client.
 * Preserves `.from(...)` and `.rpc(...)` ergonomics so UI & query callers require
 * minimal changes while running 100% on Cloud Firestore within Spark quotas.
 */
export function createFirestoreDataClient(ctx: RpcContext = {}) {
  return {
    from: (table: string) => new FirestoreQueryBuilder(table, ctx),
    rpc: (fn: string, args?: Record<string, unknown>) =>
      executeFirestoreRpc(fn, args ?? {}, ctx),
  };
}
