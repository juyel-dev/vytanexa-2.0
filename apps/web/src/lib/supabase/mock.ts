import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@vytanexa/database';

/**
 * In-memory no-op Supabase fallback used ONLY when NEXT_PUBLIC_SUPABASE_URL
 * or NEXT_PUBLIC_SUPABASE_ANON_KEY is not configured. Allows the Next.js app
 * to build and boot cleanly with empty-state / static UI instead of throwing
 * synchronously on missing env vars.
 */
export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(url && url.trim() && key && key.trim());
}

type QueryMode = 'select' | 'insert' | 'update' | 'delete' | 'upsert';

function createQueryBuilder(mode: QueryMode = 'select') {
  let singleMode = false;
  let currentMode: QueryMode = mode;

  const getResult = () => {
    if (currentMode === 'select') {
      return {
        data: singleMode ? null : [],
        error: null,
        count: 0,
        status: 200,
        statusText: 'OK',
      };
    }
    return {
      data: null,
      error: { message: 'Supabase is not configured', code: 'NOT_CONFIGURED' },
      count: 0,
      status: 503,
      statusText: 'Service Unavailable',
    };
  };

  const builder: Record<string, unknown> = {
    select: () => builder,
    insert: () => {
      currentMode = 'insert';
      return builder;
    },
    update: () => {
      currentMode = 'update';
      return builder;
    },
    delete: () => {
      currentMode = 'delete';
      return builder;
    },
    upsert: () => {
      currentMode = 'upsert';
      return builder;
    },
    eq: () => builder,
    neq: () => builder,
    gt: () => builder,
    gte: () => builder,
    lt: () => builder,
    lte: () => builder,
    like: () => builder,
    ilike: () => builder,
    is: () => builder,
    in: () => builder,
    contains: () => builder,
    containedBy: () => builder,
    overlaps: () => builder,
    not: () => builder,
    or: () => builder,
    filter: () => builder,
    match: () => builder,
    order: () => builder,
    limit: () => builder,
    range: () => builder,
    textSearch: () => builder,
    single: () => {
      singleMode = true;
      return builder;
    },
    maybeSingle: () => {
      singleMode = true;
      return builder;
    },
    then: (
      onFulfilled?: ((value: ReturnType<typeof getResult>) => unknown) | null,
      onRejected?: ((reason: unknown) => unknown) | null
    ) => Promise.resolve(getResult()).then(onFulfilled, onRejected),
  };

  return builder;
}

export function createMockSupabaseClient(): SupabaseClient<Database> {
  const mockClient = {
    from: () => createQueryBuilder('select'),
    rpc: () => Promise.resolve({ data: [], error: null }),
    auth: {
      getUser: async () => ({ data: { user: null }, error: null }),
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
      signOut: async () => ({ error: null }),
      signInWithOtp: async () => ({
        data: { user: null, session: null },
        error: { message: 'Supabase is not configured' },
      }),
      signInWithOAuth: async () => ({
        data: { provider: 'google', url: null },
        error: { message: 'Supabase is not configured' },
      }),
      verifyOtp: async () => ({
        data: { user: null, session: null },
        error: { message: 'Supabase is not configured' },
      }),
      exchangeCodeForSession: async () => ({
        data: { user: null, session: null },
        error: { message: 'Supabase is not configured' },
      }),
    },
    storage: {
      from: () => ({
        upload: async () => ({ data: null, error: { message: 'Storage is not configured' } }),
        createSignedUrl: async () => ({ data: null, error: { message: 'Storage is not configured' } }),
        getPublicUrl: () => ({ data: { publicUrl: '' } }),
      }),
    },
  };

  return mockClient as unknown as SupabaseClient<Database>;
}
