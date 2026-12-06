'use client';

import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { useLocalizedField } from '@/lib/i18n-client';
import { useT } from '@vytanexa/i18n/client';
import { HospitalCard } from '@/components/shared/HospitalCard';
import { EmptyState } from '@/components/shared/EmptyState';
import { WhatsAppIcon } from '@/components/shared/WhatsAppIcon';
import { LocationChip } from '@/components/layout/LocationChip';
import { useLocationStore } from '@/stores/location-store';
import type { Json } from '@vytanexa/database';

type PopularTest = { canonical_key: string; name_translations: Json };
type SearchResult = {
  hospital: {
    id: string;
    slug: string;
    name_translations: Json;
    cover_image_url: string | null;
    type: string;
    has_emergency_dept: boolean;
    facility_tags: string[];
    phone: string;
    rating_avg: number;
    rating_count: number;
  };
  matchedTestNames: Json[];
};

/**
 * Lab & Diagnostic Test Search — keeps the existing district-aware,
 * debounced search flow. The catalog currently supplies names/aliases only;
 * this screen does not invent preparation or clinical test details.
 */
export function LabTestsClient({
  popularTests,
  supportWhatsapp,
}: {
  popularTests: PopularTest[];
  supportWhatsapp: string;
}) {
  const { districtId } = useLocationStore();
  const localize = useLocalizedField();
  const t = useT('labTests');
  const tSearch = useT('search');
  const tCommon = useT('common');
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (query.trim().length < 2) {
      requestIdRef.current++;
      setResults(null);
      setSubmittedQuery('');
      setLoading(false);
      setFailed(false);
      return;
    }
    setLoading(true);
    setFailed(false);
    const handle = setTimeout(async () => {
      const id = ++requestIdRef.current;
      const params = new URLSearchParams({ q: query.trim() });
      if (districtId) params.set('district', districtId);
      try {
        const res = await fetch(`/api/test-search?${params.toString()}`);
        if (!res.ok) throw new Error(`status ${res.status}`);
        const json = await res.json();
        if (requestIdRef.current !== id) return;
        setResults(json.results ?? []);
        setSubmittedQuery(query.trim());
      } catch {
        if (requestIdRef.current !== id) return;
        setResults(null);
        setFailed(true);
      } finally {
        if (requestIdRef.current === id) setLoading(false);
      }
    }, 300);
    return () => clearTimeout(handle);
  }, [query, districtId, retryTick]);

  const lastLoggedRef = useRef('');
  useEffect(() => {
    if (!results || !submittedQuery || submittedQuery !== query.trim()) return;
    const key = `${submittedQuery}|${districtId ?? ''}`;
    if (lastLoggedRef.current === key) return;
    const timer = setTimeout(() => {
      lastLoggedRef.current = key;
      fetch('/api/analytics', {
        method: 'POST',
        body: JSON.stringify({
          event_type: 'test_search',
          location_id: districtId ?? null,
          metadata: { query: submittedQuery, results_count: results.length },
        }),
        keepalive: true,
      }).catch(() => {});
    }, 1000);
    return () => clearTimeout(timer);
  }, [results, submittedQuery, query, districtId]);

  return (
    <div className="pb-6">
      <LocationChip />
      <div className="px-4 py-3">
        <div className="flex h-11 items-center gap-2 rounded-full border border-neutral-200 bg-white px-4 shadow-card">
          <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-neutral-400" />
          <input
            aria-label={t('searchPlaceholder')}
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-neutral-400"
          />
        </div>
      </div>

      {query.trim().length < 2 && (
        <section className="mx-4 rounded-xl border border-neutral-200 bg-white p-4 shadow-card">
          <h2 className="mb-3 text-[14px] font-semibold text-neutral-800">{t('popularHeading')}</h2>
          {popularTests.length === 0 ? (
            <EmptyState icon={Search} title={t('noPopularTests')} />
          ) : (
            <div className="flex flex-wrap gap-2">
              {popularTests.map((test) => (
                <button
                  key={test.canonical_key}
                  type="button"
                  onClick={() => setQuery(localize(test.name_translations))}
                  className="min-h-11 rounded-full border border-neutral-200 px-4 py-2 text-[13px] font-medium text-neutral-700 transition-colors active:bg-neutral-50"
                >
                  {localize(test.name_translations)}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {loading && (
        <>
          <p className="sr-only" role="status">{tSearch('searching')}</p>
          <div aria-hidden="true" className="space-y-3 px-4 py-3">
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="animate-pulse overflow-hidden rounded-xl border border-neutral-200 bg-white p-3 shadow-card"
              >
                <div className="h-32 rounded-lg bg-neutral-100" />
                <div className="mt-3 h-4 w-2/3 rounded bg-neutral-100" />
                <div className="mt-2 h-3 w-1/3 rounded bg-neutral-100" />
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="h-11 rounded-full bg-neutral-100" />
                  <div className="h-11 rounded-full bg-neutral-100" />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {!loading && failed && (
        <div className="mx-4 rounded-xl border border-neutral-200 bg-white px-6 py-8 text-center shadow-card">
          <p className="text-[15px] font-semibold text-neutral-700">{tCommon('error')}</p>
          <button
            type="button"
            onClick={() => setRetryTick((n) => n + 1)}
            className="mt-4 min-h-11 rounded-full bg-brand-600 px-6 text-[14px] font-semibold text-white"
          >
            {tCommon('retry')}
          </button>
        </div>
      )}

      {!loading && !failed && results && results.length === 0 && (
        <div className="mx-4 rounded-xl border border-neutral-200 bg-white shadow-card">
          <EmptyState
            icon={Search}
            title={t('noResultsTitle')}
            action={
              <div className="flex flex-col items-stretch gap-2">
                <a
                  href="/hospitals?type=diagnostic"
                  className="inline-flex min-h-11 items-center justify-center rounded-full border border-neutral-200 px-4 text-[13px] font-semibold text-brand-700"
                >
                  {t('seeAllDiagnosticCenters')}
                </a>
                {supportWhatsapp && (
                  <a
                    href={`https://wa.me/${supportWhatsapp}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-life-600 px-4 text-[13px] font-semibold text-white"
                  >
                    <WhatsAppIcon className="h-4 w-4" />
                    {tSearch('whatsappCta')}
                  </a>
                )}
              </div>
            }
          />
        </div>
      )}

      {!loading && results && results.length > 0 && (
        <div className="px-0 py-3">
          <p className="mb-3 px-4 text-[13px] text-neutral-500">
            {t('resultsCountLabel', { query: submittedQuery, count: results.length })}
          </p>
          {results.map((r) => (
            <HospitalCard
              key={r.hospital.id}
              hospital={r.hospital}
              matchedTestLabel={r.matchedTestNames.map((n) => localize(n)).join(', ')}
            />
          ))}
        </div>
      )}
    </div>
  );
}
