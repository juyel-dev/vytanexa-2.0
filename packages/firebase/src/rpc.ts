import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './index';
import { OperationType, handleFirestoreError } from './errors';
import { trackFirestoreReads } from './read-counter';

export type RpcContext = {
  userId?: string | null;
  resolveUserId?: () => Promise<string | null> | string | null;
  isAdmin?: boolean;
};

export type RpcResult = {
  data: unknown;
  error: { message: string; code?: string } | null;
};

function parseWindowMs(windowStr: unknown): number {
  if (typeof windowStr !== 'string') return 3600_000;
  const m = /^(\d+)\s*(second|seconds|minute|minutes|hour|hours|day|days)$/i.exec(
    windowStr.trim()
  );
  if (!m) return 3600_000;
  const amount = Number(m[1]);
  const unit = m[2]!.toLowerCase();
  if (unit.startsWith('second')) return amount * 1000;
  if (unit.startsWith('minute')) return amount * 60_000;
  if (unit.startsWith('hour')) return amount * 3600_000;
  return amount * 86_400_000;
}

function normalizeRateKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9_:-]/g, '_').slice(0, 120);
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

/**
 * Executes all migrated Supabase RPC functions using Cloud Firestore primitives
 * (atomic transactions, `increment()`, and bounded queries).
 */
export async function executeFirestoreRpc(
  fn: string,
  rawArgs: Record<string, unknown> = {},
  ctx: RpcContext = {}
): Promise<RpcResult> {
  const uid =
    ctx.userId !== undefined
      ? ctx.userId
      : ctx.resolveUserId
        ? await ctx.resolveUserId()
        : null;
  const nowIso = new Date().toISOString();

  try {
    switch (fn) {
      case 'is_admin': {
        if (!uid) return { data: false, error: null };
        if (ctx.isAdmin) return { data: true, error: null };
        const snap = await getDoc(doc(db, 'admin_users', uid));
        trackFirestoreReads(1, 'rpc:is_admin');
        return {
          data: snap.exists() && snap.data()?.is_active === true,
          error: null,
        };
      }

      case 'check_rate_limit': {
        const rawKey = String(rawArgs.p_key ?? '');
        const maxCount = Number(rawArgs.p_max_count ?? 10);
        const windowMs = parseWindowMs(rawArgs.p_window);
        if (!rawKey) return { data: false, error: { message: 'invalid_key' } };

        const ref = doc(db, 'rate_limit_events', normalizeRateKey(rawKey));
        const allowed = await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          const nowMs = Date.now();
          if (!snap.exists()) {
            tx.set(ref, {
              key: rawKey,
              count: 1,
              window_start_ms: nowMs,
              expires_at_ms: nowMs + windowMs,
              updated_at: nowIso,
            });
            return true;
          }
          const data = snap.data() as { count?: number; expires_at_ms?: number };
          if ((data.expires_at_ms ?? 0) <= nowMs) {
            tx.set(ref, {
              key: rawKey,
              count: 1,
              window_start_ms: nowMs,
              expires_at_ms: nowMs + windowMs,
              updated_at: nowIso,
            });
            return true;
          }
          const current = Number(data.count ?? 0);
          if (current >= maxCount) return false;
          tx.update(ref, { count: current + 1, updated_at: nowIso });
          return true;
        });
        trackFirestoreReads(1, 'rpc:check_rate_limit');
        return { data: allowed, error: null };
      }

      case 'get_trending_searches': {
        const limitCount = Math.min(Math.max(Number(rawArgs.p_limit ?? 8), 1), 20);
        const q = query(
          collection(db, 'analytics_events'),
          where('event_type', '==', 'search'),
          orderBy('created_at', 'desc'),
          limit(50)
        );
        const snap = await getDocs(q).catch(() => null);
        if (!snap) return { data: [], error: null };
        trackFirestoreReads(snap.size, 'rpc:get_trending_searches');
        const counts = new Map<string, number>();
        for (const d of snap.docs) {
          const term = (d.data()?.metadata as { query?: string } | undefined)?.query?.trim();
          if (term && term.length >= 2) {
            counts.set(term, (counts.get(term) ?? 0) + 1);
          }
        }
        const trending = Array.from(counts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, limitCount)
          .map(([queryText, searchCount]) => ({ query: queryText, count: searchCount }));
        return { data: trending, error: null };
      }

      case 'register_blood_donor': {
        if (!uid) return { data: 'unauthenticated', error: null };
        const name = String(rawArgs.p_name ?? '').trim();
        const phone = String(rawArgs.p_phone ?? '').trim();
        const bloodGroup = String(rawArgs.p_blood_group ?? '').trim();
        const locationId = String(rawArgs.p_location_id ?? '').trim();
        const consent = rawArgs.p_consent === true;

        if (!consent) return { data: 'consent_required', error: null };
        if (!/^[6-9]\d{9}$/.test(phone)) return { data: 'invalid_phone', error: null };
        if (!locationId) return { data: 'invalid_location', error: null };

        // Check existing donor for user (1 listing per user)
        const existingSnap = await getDocs(
          query(collection(db, 'blood_donors'), where('user_id', '==', uid), limit(1))
        );
        trackFirestoreReads(existingSnap.size, 'rpc:register_blood_donor');
        if (!existingSnap.empty) {
          return { data: 'already_listed', error: null };
        }

        // 90-day per-phone rate limit
        const rl = await executeFirestoreRpc(
          'check_rate_limit',
          { p_key: `donor_reg:${phone}`, p_max_count: 1, p_window: '90 days' },
          ctx
        );
        if (rl.data === false) return { data: 'rate_limited', error: null };

        const donorId = crypto.randomUUID();
        const batch = writeBatch(db);
        batch.set(doc(db, 'blood_donors', donorId), {
          id: donorId,
          user_id: uid,
          name,
          blood_group: bloodGroup,
          location_id: locationId,
          consent_contact: true,
          verification_status: 'verified',
          is_available: true,
          last_donated_at: null,
          deleted_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        });
        // Phone PII isolated in separate collection per Eight Pillars & DPDP Act 2023
        batch.set(doc(db, 'blood_donor_contacts', donorId), {
          id: donorId,
          user_id: uid,
          phone,
          consent_contact: true,
          verification_status: 'verified',
          deleted_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        });
        await batch.commit();
        return { data: 'ok', error: null };
      }

      case 'list_blood_donors': {
        const bloodGroup = typeof rawArgs.p_blood_group === 'string' ? rawArgs.p_blood_group : null;
        const locationId = typeof rawArgs.p_location_id === 'string' ? rawArgs.p_location_id : null;
        const pageSize = Math.min(Math.max(Number(rawArgs.p_limit ?? 20), 1), 50);
        const offset = Math.max(Number(rawArgs.p_offset ?? 0), 0);

        const constraints = [
          where('verification_status', '==', 'verified'),
          where('deleted_at', '==', null),
        ];
        if (bloodGroup) constraints.push(where('blood_group', '==', bloodGroup));
        if (locationId) constraints.push(where('location_id', '==', locationId));

        const snap = await getDocs(
          query(collection(db, 'blood_donors'), ...constraints, limit(offset + pageSize))
        );
        trackFirestoreReads(snap.size, 'rpc:list_blood_donors');

        const items = snap.docs.slice(offset, offset + pageSize).map((d) => {
          const row = d.data();
          return {
            id: row.id ?? d.id,
            name: row.name ?? '',
            blood_group: row.blood_group ?? '',
            location_id: row.location_id ?? null,
            last_donated_at: row.last_donated_at ?? null,
          };
        });
        return { data: items, error: null };
      }

      case 'get_donor_phone': {
        if (!uid) return { data: null, error: { message: 'unauthenticated', code: '42501' } };
        const donorId = String(rawArgs.p_donor_id ?? '');
        if (!donorId) return { data: null, error: { message: 'not_found' } };

        const rl = await executeFirestoreRpc(
          'check_rate_limit',
          { p_key: `donor_reveal_user:${uid}`, p_max_count: 10, p_window: '24 hours' },
          ctx
        );
        if (rl.data === false) {
          return { data: null, error: { message: 'rate_limited', code: 'P4290' } };
        }

        const contactSnap = await getDoc(doc(db, 'blood_donor_contacts', donorId));
        trackFirestoreReads(1, 'rpc:get_donor_phone');
        if (!contactSnap.exists()) return { data: null, error: null };
        const contact = contactSnap.data();
        if (
          contact.deleted_at != null ||
          contact.consent_contact !== true ||
          contact.verification_status !== 'verified'
        ) {
          return { data: null, error: null };
        }
        return { data: contact.phone ?? null, error: null };
      }

      case 'submit_question': {
        const questionId = crypto.randomUUID();
        const docData = {
          id: questionId,
          user_id: uid,
          title: String(rawArgs.p_title ?? '').trim(),
          body: String(rawArgs.p_body ?? '').trim(),
          category_id: rawArgs.p_category_id ?? null,
          author_name: rawArgs.p_author_name ?? null,
          status: 'pending',
          upvote_count: 0,
          answer_count: 0,
          deleted_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        };
        await setDoc(doc(db, 'questions', questionId), docData);
        return { data: docData, error: null };
      }

      case 'submit_answer': {
        const questionId = String(rawArgs.p_question_id ?? '');
        if (!questionId) return { data: null, error: { message: 'missing_question_id' } };
        const answerId = crypto.randomUUID();
        const answerData = {
          id: answerId,
          question_id: questionId,
          user_id: uid,
          doctor_id: rawArgs.p_doctor_id ?? null,
          body: String(rawArgs.p_body ?? '').trim(),
          author_name: rawArgs.p_author_name ?? null,
          is_verified_doctor: Boolean(rawArgs.p_doctor_id),
          status: 'approved',
          deleted_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        };
        await runTransaction(db, async (tx) => {
          const qRef = doc(db, 'questions', questionId);
          tx.set(doc(db, 'answers', answerId), answerData);
          tx.update(qRef, { answer_count: increment(1), updated_at: nowIso });
        });
        return { data: answerData, error: null };
      }

      case 'toggle_question_upvote': {
        const questionId = String(rawArgs.p_question_id ?? '');
        const sessionKey = String(rawArgs.p_session_id ?? uid ?? '');
        if (!questionId || !sessionKey) {
          return { data: null, error: { message: 'invalid_upvote' } };
        }
        const voteId = `${questionId}_${normalizeRateKey(sessionKey)}`;
        const voteRef = doc(db, 'question_upvotes', voteId);
        const qRef = doc(db, 'questions', questionId);

        const result = await runTransaction(db, async (tx) => {
          const [voteSnap, qSnap] = await Promise.all([tx.get(voteRef), tx.get(qRef)]);
          const currentCount = Number(qSnap.data()?.upvote_count ?? 0);
          if (voteSnap.exists()) {
            tx.delete(voteRef);
            const nextCount = Math.max(0, currentCount - 1);
            tx.update(qRef, { upvote_count: nextCount, updated_at: nowIso });
            return { upvoted: false, upvote_count: nextCount };
          }
          tx.set(voteRef, {
            id: voteId,
            question_id: questionId,
            user_id: uid,
            session_id: sessionKey,
            created_at: nowIso,
          });
          const nextCount = currentCount + 1;
          tx.update(qRef, { upvote_count: nextCount, updated_at: nowIso });
          return { upvoted: true, upvote_count: nextCount };
        });
        trackFirestoreReads(2, 'rpc:toggle_question_upvote');
        return { data: result, error: null };
      }

      case 'submit_review': {
        const entityType = String(rawArgs.p_entity_type ?? 'doctor');
        const entityId = String(rawArgs.p_entity_id ?? '');
        const rating = Number(rawArgs.p_rating ?? 0);
        if (!entityId || rating < 1 || rating > 5) {
          return { data: null, error: { message: 'invalid_review' } };
        }
        const reviewId = crypto.randomUUID();
        const reviewData = {
          id: reviewId,
          entity_type: entityType,
          entity_id: entityId,
          user_id: uid,
          rating,
          comment: rawArgs.p_comment ?? null,
          reviewer_name: rawArgs.p_reviewer_name ?? null,
          status: 'pending',
          deleted_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        };
        await setDoc(doc(db, 'reviews', reviewId), reviewData);
        return { data: reviewData, error: null };
      }

      case 'submit_patient_lead': {
        const leadId = crypto.randomUUID();
        const leadData = {
          id: leadId,
          user_id: uid,
          entity_type: String(rawArgs.p_entity_type ?? 'doctor'),
          entity_id: String(rawArgs.p_entity_id ?? ''),
          chamber_id: rawArgs.p_chamber_id ?? null,
          patient_name: String(rawArgs.p_patient_name ?? '').trim(),
          patient_phone: String(rawArgs.p_patient_phone ?? '').trim(),
          notes: rawArgs.p_notes ?? null,
          preferred_date: rawArgs.p_preferred_date ?? null,
          status: 'new',
          created_at: nowIso,
          updated_at: nowIso,
        };
        await setDoc(doc(db, 'leads', leadId), leadData);
        return { data: { id: leadId, status: 'ok' }, error: null };
      }

      case 'submit_data_report': {
        const reportId = crypto.randomUUID();
        const reportData = {
          id: reportId,
          user_id: uid,
          entity_type: String(rawArgs.p_entity_type ?? ''),
          entity_id: String(rawArgs.p_entity_id ?? ''),
          issue_type: String(rawArgs.p_issue_type ?? 'incorrect_info'),
          description: String(rawArgs.p_description ?? ''),
          status: 'pending',
          created_at: nowIso,
          updated_at: nowIso,
        };
        await setDoc(doc(db, 'data_reports', reportId), reportData);
        return { data: { id: reportId, status: 'ok' }, error: null };
      }

      case 'submit_poll_vote': {
        const pollId = String(rawArgs.p_poll_id ?? '');
        const optionId = String(rawArgs.p_option_id ?? '');
        const voterKey = String(rawArgs.p_voter_key ?? uid ?? '');
        if (!pollId || !optionId || !voterKey) {
          return { data: null, error: { message: 'invalid_vote' } };
        }
        const voteId = `${pollId}_${normalizeRateKey(voterKey)}`;
        const voteRef = doc(db, 'poll_votes', voteId);
        const pollRef = doc(db, 'polls', pollId);

        await runTransaction(db, async (tx) => {
          const [voteSnap, pollSnap] = await Promise.all([tx.get(voteRef), tx.get(pollRef)]);
          if (voteSnap.exists()) {
            throw new Error('already_voted');
          }
          tx.set(voteRef, {
            id: voteId,
            poll_id: pollId,
            option_id: optionId,
            user_id: uid,
            created_at: nowIso,
          });
          if (pollSnap.exists()) {
            const pdata = pollSnap.data() as {
              total_votes?: number;
              poll_options?: { id: string; vote_count?: number }[];
            };
            const updatedOptions = (pdata.poll_options ?? []).map((opt) =>
              opt.id === optionId
                ? { ...opt, vote_count: (opt.vote_count ?? 0) + 1 }
                : opt
            );
            tx.update(pollRef, {
              total_votes: (pdata.total_votes ?? 0) + 1,
              poll_options: updatedOptions,
              updated_at: nowIso,
            });
          }
        });
        trackFirestoreReads(2, 'rpc:submit_poll_vote');
        return { data: { status: 'ok' }, error: null };
      }

      case 'delete_my_account': {
        if (!uid) return { data: 'unauthenticated', error: null };
        const adminSnap = await getDoc(doc(db, 'admin_users', uid));
        trackFirestoreReads(1, 'rpc:delete_my_account');
        if (adminSnap.exists() && adminSnap.data()?.is_active) {
          return { data: 'admin_account', error: null };
        }

        const [donors, favs, reads, pushSubs, questions, answers, reviews] = await Promise.all([
          getDocs(query(collection(db, 'blood_donors'), where('user_id', '==', uid), limit(10))),
          getDocs(query(collection(db, 'user_favorites'), where('user_id', '==', uid), limit(50))),
          getDocs(
            query(collection(db, 'notification_reads'), where('user_id', '==', uid), limit(50))
          ),
          getDocs(
            query(collection(db, 'push_subscriptions'), where('user_id', '==', uid), limit(20))
          ),
          getDocs(query(collection(db, 'questions'), where('user_id', '==', uid), limit(50))),
          getDocs(query(collection(db, 'answers'), where('user_id', '==', uid), limit(50))),
          getDocs(query(collection(db, 'reviews'), where('user_id', '==', uid), limit(50))),
        ]);

        const batch = writeBatch(db);
        for (const d of donors.docs) {
          batch.delete(d.ref);
          batch.delete(doc(db, 'blood_donor_contacts', d.id));
        }
        for (const d of favs.docs) batch.delete(d.ref);
        for (const d of reads.docs) batch.delete(d.ref);
        for (const d of pushSubs.docs) batch.delete(d.ref);
        for (const d of questions.docs) {
          batch.update(d.ref, { user_id: null, author_name: null, updated_at: nowIso });
        }
        for (const d of answers.docs) {
          batch.update(d.ref, { user_id: null, author_name: null, updated_at: nowIso });
        }
        for (const d of reviews.docs) {
          batch.update(d.ref, { user_id: null, reviewer_name: null, updated_at: nowIso });
        }
        batch.delete(doc(db, 'users', uid));
        await batch.commit();
        return { data: 'ok', error: null };
      }

      case 'get_my_questions': {
        if (!uid) return { data: [], error: null };
        const snap = await getDocs(
          query(
            collection(db, 'questions'),
            where('user_id', '==', uid),
            orderBy('created_at', 'desc'),
            limit(30)
          )
        );
        trackFirestoreReads(snap.size, 'rpc:get_my_questions');
        return { data: snap.docs.map((d) => ({ id: d.id, ...d.data() })), error: null };
      }

      case 'get_my_answers': {
        if (!uid) return { data: [], error: null };
        const snap = await getDocs(
          query(
            collection(db, 'answers'),
            where('user_id', '==', uid),
            orderBy('created_at', 'desc'),
            limit(30)
          )
        );
        trackFirestoreReads(snap.size, 'rpc:get_my_answers');
        return { data: snap.docs.map((d) => ({ id: d.id, ...d.data() })), error: null };
      }

      case 'get_my_reviews': {
        if (!uid) return { data: [], error: null };
        const snap = await getDocs(
          query(
            collection(db, 'reviews'),
            where('user_id', '==', uid),
            orderBy('created_at', 'desc'),
            limit(30)
          )
        );
        trackFirestoreReads(snap.size, 'rpc:get_my_reviews');
        return { data: snap.docs.map((d) => ({ id: d.id, ...d.data() })), error: null };
      }

      case 'register_push_subscription': {
        const rawFcm = typeof rawArgs.p_fcm_token === 'string' ? rawArgs.p_fcm_token.trim() : '';
        const rawEndpoint = typeof rawArgs.p_endpoint === 'string' ? rawArgs.p_endpoint.trim() : '';
        const endpoint = (rawEndpoint || (rawFcm ? `https://fcm.googleapis.com/fcm/send/${rawFcm}` : '')).slice(0, 500);
        if (!endpoint || endpoint.length < 8) {
          return { data: null, error: { message: 'missing_endpoint' } };
        }
        const fcmToken = (rawFcm || endpoint).slice(0, 500);
        const subId = normalizeRateKey(rawFcm || endpoint);
        const ua =
          typeof rawArgs.p_user_agent === 'string' && rawArgs.p_user_agent.trim()
            ? rawArgs.p_user_agent.trim().slice(0, 300)
            : null;
        await setDoc(
          doc(db, 'push_subscriptions', subId),
          {
            id: subId,
            user_id: uid,
            endpoint,
            fcm_token: fcmToken,
            p256dh: typeof rawArgs.p_p256dh === 'string' && rawArgs.p_p256dh.trim() ? rawArgs.p_p256dh.slice(0, 300) : null,
            auth: typeof rawArgs.p_auth === 'string' && rawArgs.p_auth.trim() ? rawArgs.p_auth.slice(0, 200) : null,
            topics: Array.isArray(rawArgs.p_topics)
              ? (rawArgs.p_topics as string[]).slice(0, 10)
              : ['general', 'emergency'],
            locale:
              rawArgs.p_locale === 'bn' || rawArgs.p_locale === 'en' || rawArgs.p_locale === 'hi'
                ? rawArgs.p_locale
                : 'bn',
            user_agent: ua,
            last_seen_at: nowIso,
            updated_at: nowIso,
            created_at: nowIso,
          },
          { merge: true }
        );
        return { data: 'ok', error: null };
      }

      case 'unregister_push_subscription': {
        const rawFcm = typeof rawArgs.p_fcm_token === 'string' ? rawArgs.p_fcm_token.trim() : '';
        const rawEndpoint = typeof rawArgs.p_endpoint === 'string' ? rawArgs.p_endpoint.trim() : '';
        if (!rawFcm && !rawEndpoint) return { data: 'ok', error: null };
        const keys = new Set<string>();
        if (rawFcm) keys.add(normalizeRateKey(rawFcm));
        if (rawEndpoint) keys.add(normalizeRateKey(rawEndpoint));
        await Promise.all(
          Array.from(keys).map((k) => deleteDoc(doc(db, 'push_subscriptions', k)))
        );
        return { data: 'ok', error: null };
      }

      case 'prune_push_subscriptions':
      case 'prune_push_deliveries': {
        return { data: 0, error: null };
      }

      case 'push_delivery_summary': {
        const ids = Array.isArray(rawArgs.p_ids) ? (rawArgs.p_ids as string[]) : [];
        if (ids.length === 0) return { data: [], error: null };
        const grouped = new Map<string, { notification_id: string; status: string; n: number; retryable: number }>();
        // Bounded fetch across up to 10 notification IDs per page
        const snap = await getDocs(
          query(collection(db, 'push_deliveries'), where('notification_id', 'in', ids.slice(0, 10)), limit(200))
        ).catch(() => null);
        if (snap) {
          trackFirestoreReads(snap.size, 'rpc:push_delivery_summary');
          for (const d of snap.docs) {
            const r = d.data() as { notification_id?: string; status?: string; attempts?: number };
            const nid = r.notification_id ?? '';
            const status = r.status ?? 'sent';
            const key = `${nid}:${status}`;
            const cur = grouped.get(key) ?? { notification_id: nid, status, n: 0, retryable: 0 };
            cur.n += 1;
            if ((status === 'failed' || status === 'skipped') && Number(r.attempts ?? 0) < 3) {
              cur.retryable += 1;
            }
            grouped.set(key, cur);
          }
        }
        return { data: Array.from(grouped.values()), error: null };
      }

      // Doctor Portal RPCs
      case 'get_my_doctor_account': {
        if (!uid) return { data: [], error: null };
        const acctSnap = await getDoc(doc(db, 'doctor_accounts', uid));
        trackFirestoreReads(1, 'rpc:get_my_doctor_account');
        if (!acctSnap.exists()) return { data: [], error: null };
        const acct = acctSnap.data();
        const doctorId = acct?.doctor_id;
        if (!doctorId) return { data: [], error: null };
        const docSnap = await getDoc(doc(db, 'doctors', String(doctorId)));
        trackFirestoreReads(1, 'rpc:get_my_doctor_account:doctor');
        if (!docSnap.exists()) return { data: [], error: null };
        const d = docSnap.data();
        return {
          data: [
            {
              consented_at: acct.consented_at ?? acct.created_at ?? nowIso,
              doctor_id: String(doctorId),
              hidden_by_doctor: Boolean(d.hidden_by_doctor ?? d.is_hidden),
              slug: String(d.slug ?? ''),
              verification_status: d.verification_status ?? 'pending',
            },
          ],
          error: null,
        };
      }

      case 'get_my_doctor_home': {
        if (!uid) return { data: [], error: null };
        const acctSnap = await getDoc(doc(db, 'doctor_accounts', uid));
        trackFirestoreReads(1, 'rpc:get_my_doctor_home');
        if (!acctSnap.exists()) return { data: [], error: null };
        const doctorId = acctSnap.data()?.doctor_id;
        if (!doctorId) return { data: [], error: null };
        const [docSnap, chambersSnap] = await Promise.all([
          getDoc(doc(db, 'doctors', String(doctorId))),
          getDocs(
            query(
              collection(db, 'chambers'),
              where('doctor_id', '==', String(doctorId)),
              where('deleted_at', '==', null),
              limit(20)
            )
          ),
        ]);
        trackFirestoreReads(1 + chambersSnap.size, 'rpc:get_my_doctor_home:detail');
        if (!docSnap.exists()) return { data: [], error: null };
        const d = docSnap.data();
        return {
          data: [
            {
              doctor_id: docSnap.id,
              chamber_count: chambersSnap.docs.filter((c) => c.data()?.is_active !== false).length,
              bio_translations: d.bio_translations ?? {},
              degree: Array.isArray(d.degree) ? d.degree : [],
              expertise_tags: Array.isArray(d.expertise_tags) ? d.expertise_tags : [],
              experience_years: Number(d.experience_years ?? 0),
              hidden_by_doctor: Boolean(d.hidden_by_doctor ?? d.is_hidden),
              languages: Array.isArray(d.languages) ? d.languages : [],
              name_translations: d.name_translations ?? {},
              photo_url: d.photo_url ?? '',
              registration_unverified: Boolean(d.registration_unverified),
              slug: String(d.slug ?? ''),
              verification_status: d.verification_status ?? 'pending',
              view_count: Number(d.view_count ?? 0),
            },
          ],
          error: null,
        };
      }

      case 'get_my_doctor_profile': {
        if (!uid) return { data: null, error: null };
        const acctSnap = await getDoc(doc(db, 'doctor_accounts', uid));
        trackFirestoreReads(1, 'rpc:get_my_doctor_profile');
        if (!acctSnap.exists()) return { data: null, error: null };
        const doctorId = acctSnap.data()?.doctor_id;
        if (!doctorId) return { data: null, error: null };
        const [docSnap, chambersSnap] = await Promise.all([
          getDoc(doc(db, 'doctors', String(doctorId))),
          getDocs(
            query(
              collection(db, 'chambers'),
              where('doctor_id', '==', String(doctorId)),
              where('deleted_at', '==', null),
              limit(20)
            )
          ),
        ]);
        trackFirestoreReads(1 + chambersSnap.size, 'rpc:get_my_doctor_profile:detail');
        if (!docSnap.exists()) return { data: null, error: null };
        const d = docSnap.data();
        const doctor = {
          id: docSnap.id,
          slug: String(d.slug ?? ''),
          name_translations: (d.name_translations as Record<string, string>) ?? {},
          bio_translations: (d.bio_translations as Record<string, string>) ?? {},
          photo_url: (d.photo_url as string | null) ?? null,
          category_id: (d.category_id as string | null) ?? null,
          degree: Array.isArray(d.degree) ? d.degree : [],
          expertise_tags: Array.isArray(d.expertise_tags) ? d.expertise_tags : [],
          treats_conditions: Array.isArray(d.treats_conditions) ? d.treats_conditions : [],
          languages: Array.isArray(d.languages) ? d.languages : [],
          experience_years: typeof d.experience_years === 'number' ? d.experience_years : null,
          whatsapp_number: (d.whatsapp_number as string | null) ?? null,
          registration_no: (d.registration_no as string | null) ?? null,
          registration_council: (d.registration_council as string | null) ?? null,
          verification_status: d.verification_status ?? 'pending',
          registration_unverified: Boolean(d.registration_unverified),
          hidden_by_doctor: Boolean(d.hidden_by_doctor ?? d.is_hidden),
        };
        const chambers = chambersSnap.docs.map((c) => {
          const cd = c.data();
          return {
            id: c.id,
            chamber_name: String(cd.chamber_name ?? ''),
            location_id: String(cd.location_id ?? ''),
            address_line: String(cd.address_line ?? ''),
            phone: (cd.phone as string | null) ?? null,
            whatsapp_number: (cd.whatsapp_number as string | null) ?? null,
            map_link: (cd.map_link as string | null) ?? null,
            consultation_fee: typeof cd.consultation_fee === 'number' ? cd.consultation_fee : null,
            schedule: Array.isArray(cd.schedule) ? cd.schedule : null,
            is_primary: Boolean(cd.is_primary),
            is_active: cd.is_active !== false,
          };
        });
        return { data: { doctor, chambers }, error: null };
      }

      case 'doctor_submit_photo': {
        if (!uid) return { data: null, error: { message: 'not_authenticated' } };
        const url = String(rawArgs.p_path ?? '').trim();
        if (!/^https:\/\//i.test(url)) {
          return { data: null, error: { message: 'invalid_url' } };
        }
        const acctSnap = await getDoc(doc(db, 'doctor_accounts', uid));
        trackFirestoreReads(1, 'rpc:doctor_submit_photo');
        const doctorId = acctSnap.data()?.doctor_id;
        if (!doctorId) return { data: null, error: { message: 'no_doctor_profile' } };

        const subId = crypto.randomUUID();
        // TODO(storage): Switch storage_path to Firebase Storage object path when upgraded to Blaze plan.
        await setDoc(doc(db, 'doctor_photo_submissions', subId), {
          id: subId,
          doctor_id: doctorId,
          user_id: uid,
          storage_path: url,
          status: 'pending',
          decision_note: null,
          decided_by: null,
          decided_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        });
        return { data: subId, error: null };
      }

      case 'doctor_set_hidden': {
        if (!uid) return { data: null, error: { message: 'not_authenticated' } };
        const acctSnap = await getDoc(doc(db, 'doctor_accounts', uid));
        const doctorId = acctSnap.data()?.doctor_id;
        if (!doctorId) return { data: null, error: { message: 'no_doctor_profile' } };
        const hidden = rawArgs.p_hidden === true;
        await updateDoc(doc(db, 'doctors', String(doctorId)), {
          hidden_by_doctor: hidden,
          is_hidden: hidden,
          updated_at: nowIso,
        });
        return { data: hidden, error: null };
      }

      case 'doctor_update_profile': {
        if (!uid) return { data: null, error: { message: 'not_authenticated' } };
        const acctSnap = await getDoc(doc(db, 'doctor_accounts', uid));
        const doctorId = acctSnap.data()?.doctor_id;
        if (!doctorId) return { data: null, error: { message: 'no_doctor_profile' } };
        const changes = (rawArgs.p_changes && typeof rawArgs.p_changes === 'object'
          ? (rawArgs.p_changes as Record<string, unknown>)
          : {}) as Record<string, unknown>;
        const docRef = doc(db, 'doctors', String(doctorId));
        const docSnap = await getDoc(docRef);
        trackFirestoreReads(2, 'rpc:doctor_update_profile');
        const prev = docSnap.exists() ? docSnap.data() : {};

        const mergedPatch: Record<string, unknown> = { updated_at: nowIso };
        const diffForReview: Record<string, { before: unknown; after: unknown }> = {};
        let needsReview = false;
        const reviewFields = new Set([
          'name_translations',
          'category_id',
          'degree',
          'registration_no',
          'registration_council',
        ]);

        for (const [k, v] of Object.entries(changes)) {
          if ((k === 'name_translations' || k === 'bio_translations') && v && typeof v === 'object') {
            mergedPatch[k] = { ...((prev[k] as Record<string, unknown>) ?? {}), ...(v as Record<string, unknown>) };
          } else {
            mergedPatch[k] = v;
          }
          if (reviewFields.has(k)) {
            needsReview = true;
            diffForReview[k] = { before: prev[k] ?? null, after: mergedPatch[k] };
          }
        }
        if ('registration_no' in changes || 'registration_council' in changes) {
          mergedPatch.registration_unverified = true;
        }

        const batch = writeBatch(db);
        batch.update(docRef, mergedPatch);
        if (needsReview) {
          const revId = crypto.randomUUID();
          batch.set(doc(db, 'doctor_profile_revisions', revId), {
            id: revId,
            doctor_id: String(doctorId),
            actor_user_id: uid,
            changes: diffForReview,
            needs_review: true,
            reviewed_at: null,
            created_at: nowIso,
          });
        }
        await batch.commit();
        return { data: { needs_review: needsReview }, error: null };
      }

      case 'doctor_save_chamber': {
        if (!uid) return { data: null, error: { message: 'not_authenticated' } };
        const acctSnap = await getDoc(doc(db, 'doctor_accounts', uid));
        const doctorId = acctSnap.data()?.doctor_id;
        if (!doctorId) return { data: null, error: { message: 'no_doctor_profile' } };
        const pData = (rawArgs.p_data && typeof rawArgs.p_data === 'object'
          ? (rawArgs.p_data as Record<string, unknown>)
          : rawArgs) as Record<string, unknown>;
        const chamberId =
          typeof rawArgs.p_chamber_id === 'string' && rawArgs.p_chamber_id.trim()
            ? rawArgs.p_chamber_id.trim()
            : crypto.randomUUID();
        await setDoc(
          doc(db, 'chambers', chamberId),
          {
            id: chamberId,
            doctor_id: String(doctorId),
            chamber_name: pData.chamber_name ?? '',
            address_line: pData.address_line ?? '',
            location_id: pData.location_id ?? null,
            phone: pData.phone ?? null,
            whatsapp_number: pData.whatsapp_number ?? null,
            map_link: pData.map_link ?? null,
            schedule: pData.schedule ?? [],
            consultation_fee: pData.consultation_fee ?? null,
            is_primary: Boolean(pData.is_primary),
            is_active: pData.is_active !== false,
            deleted_at: null,
            updated_at: nowIso,
          },
          { merge: true }
        );
        return { data: chamberId, error: null };
      }

      case 'doctor_delete_chamber': {
        if (!uid) return { data: null, error: { message: 'not_authenticated' } };
        const chamberId = String(rawArgs.p_chamber_id ?? rawArgs.p_id ?? '');
        if (!chamberId) return { data: null, error: { message: 'chamber_not_found' } };
        await updateDoc(doc(db, 'chambers', chamberId), {
          deleted_at: nowIso,
          updated_at: nowIso,
        });
        return { data: null, error: null };
      }

      case 'request_doctor_claim': {
        if (!uid) return { data: null, error: { message: 'not_authenticated' } };
        const claimId = crypto.randomUUID();
        await setDoc(doc(db, 'doctor_claims', claimId), {
          id: claimId,
          doctor_id: String(rawArgs.p_doctor_id ?? ''),
          user_id: uid,
          registration_no_given: rawArgs.p_registration_no ?? null,
          note: rawArgs.p_note ?? null,
          consent_version: rawArgs.p_consent_version ?? 'v1',
          status: 'pending',
          created_at: nowIso,
          updated_at: nowIso,
        });
        return { data: claimId, error: null };
      }

      case 'withdraw_doctor_claim': {
        if (!uid) return { data: null, error: { message: 'not_authenticated' } };
        const claimId = String(rawArgs.p_claim_id ?? '');
        if (!claimId) return { data: null, error: { message: 'missing_id' } };
        await updateDoc(doc(db, 'doctor_claims', claimId), {
          status: 'withdrawn',
          updated_at: nowIso,
        });
        return { data: null, error: null };
      }

      case 'redeem_doctor_invite': {
        if (!uid) return { data: null, error: { message: 'not_authenticated' } };
        const token = String(rawArgs.p_token ?? '').trim();
        if (!token) return { data: null, error: { message: 'invite_invalid' } };
        const snap = await getDocs(
          query(collection(db, 'doctor_claim_invites'), where('token', '==', token), limit(1))
        );
        trackFirestoreReads(snap.size, 'rpc:redeem_doctor_invite');
        if (snap.empty) return { data: null, error: { message: 'invite_invalid' } };
        const inviteDoc = snap.docs[0]!;
        const invite = inviteDoc.data();
        if (invite.redeemed_at) return { data: null, error: { message: 'invite_used' } };

        const batch = writeBatch(db);
        batch.update(inviteDoc.ref, {
          redeemed_at: nowIso,
          redeemed_by: uid,
        });
        batch.set(doc(db, 'doctor_accounts', uid), {
          id: uid,
          user_id: uid,
          doctor_id: invite.doctor_id,
          consent_version: rawArgs.p_consent_version ?? 'v1',
          consented_at: nowIso,
          created_at: nowIso,
          updated_at: nowIso,
        });
        await batch.commit();
        return { data: invite.doctor_id, error: null };
      }

      case 'admin_decide_doctor_claim': {
        if (!ctx.isAdmin) return { data: null, error: { message: 'forbidden' } };
        const claimId = String(rawArgs.p_id ?? '');
        const decision = String(rawArgs.p_decision ?? '');
        const claimSnap = await getDoc(doc(db, 'doctor_claims', claimId));
        if (!claimSnap.exists()) return { data: null, error: { message: 'not_found' } };
        const claim = claimSnap.data();
        const batch = writeBatch(db);
        batch.update(claimSnap.ref, {
          status: decision === 'approve' ? 'approved' : 'rejected',
          decision_note: rawArgs.p_note ?? null,
          decided_by: rawArgs.p_admin_id ?? uid,
          decided_at: nowIso,
          updated_at: nowIso,
        });
        if (decision === 'approve' && claim.user_id && claim.doctor_id) {
          batch.set(doc(db, 'doctor_accounts', String(claim.user_id)), {
            id: String(claim.user_id),
            user_id: String(claim.user_id),
            doctor_id: String(claim.doctor_id),
            consented_at: nowIso,
            created_at: nowIso,
            updated_at: nowIso,
          });
        }
        await batch.commit();
        return { data: decision, error: null };
      }

      case 'admin_decide_doctor_photo': {
        if (!ctx.isAdmin) return { data: null, error: { message: 'forbidden' } };
        const photoId = String(rawArgs.p_id ?? '');
        const decision = String(rawArgs.p_decision ?? '');
        const photoSnap = await getDoc(doc(db, 'doctor_photo_submissions', photoId));
        if (!photoSnap.exists()) return { data: null, error: { message: 'not_found' } };
        const sub = photoSnap.data();
        const batch = writeBatch(db);
        batch.update(photoSnap.ref, {
          status: decision === 'approve' ? 'approved' : 'rejected',
          decision_note: rawArgs.p_note ?? null,
          decided_by: rawArgs.p_admin_id ?? uid,
          decided_at: nowIso,
          updated_at: nowIso,
        });
        if (decision === 'approve' && rawArgs.p_photo_url && sub.doctor_id) {
          batch.update(doc(db, 'doctors', String(sub.doctor_id)), {
            photo_url: String(rawArgs.p_photo_url),
            updated_at: nowIso,
          });
        }
        await batch.commit();
        return { data: decision, error: null };
      }

      case 'admin_review_doctor_revision': {
        if (!ctx.isAdmin) return { data: null, error: { message: 'forbidden' } };
        const revId = String(rawArgs.p_revision_id ?? rawArgs.p_id ?? '');
        const decision = String(rawArgs.p_decision ?? 'approve');
        const restoreBadge = rawArgs.p_restore_badge === true;
        const revRef = doc(db, 'doctor_profile_revisions', revId);
        const revSnap = await getDoc(revRef);
        if (!revSnap.exists()) return { data: null, error: { message: 'not_found' } };
        const rev = revSnap.data();
        const batch = writeBatch(db);
        batch.update(revRef, {
          reviewed_at: nowIso,
          reviewed_by: rawArgs.p_admin_id ?? uid,
          decision,
        });
        if (rev.doctor_id) {
          const docPatch: Record<string, unknown> = { updated_at: nowIso };
          if (decision === 'revert' && rev.changes && typeof rev.changes === 'object') {
            for (const [field, pair] of Object.entries(rev.changes as Record<string, { before?: unknown }>)) {
              if (pair && typeof pair === 'object' && 'before' in pair) {
                docPatch[field] = pair.before ?? null;
              }
            }
          }
          if (restoreBadge) {
            docPatch.registration_unverified = false;
          }
          batch.update(doc(db, 'doctors', String(rev.doctor_id)), docPatch);
        }
        await batch.commit();
        return { data: decision, error: null };
      }

      case 'admin_analytics_summary': {
        const since = typeof rawArgs.p_since === 'string' ? rawArgs.p_since : new Date(Date.now() - 30 * 86_400_000).toISOString();
        const topN = Math.min(Math.max(Number(rawArgs.p_top ?? 5), 1), 25);
        const snap = await getDocs(
          query(
            collection(db, 'analytics_events'),
            where('created_at', '>=', since),
            orderBy('created_at', 'desc'),
            limit(200)
          )
        ).catch(() => null);
        const dailyMap = new Map<string, number>();
        const docMap = new Map<string, number>();
        const searchMap = new Map<string, number>();
        const locMap = new Map<string, number>();
        const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        if (snap) {
          trackFirestoreReads(snap.size, 'rpc:admin_analytics_summary');
          for (const d of snap.docs) {
            const ev = d.data() as {
              created_at?: string;
              event_type?: string;
              entity_type?: string;
              entity_id?: string;
              location_id?: string;
              metadata?: { query?: string };
            };
            const day = typeof ev.created_at === 'string' ? ev.created_at.slice(0, 10) : '';
            if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
              dailyMap.set(day, (dailyMap.get(day) ?? 0) + 1);
            }
            if (ev.entity_type === 'doctor' && typeof ev.entity_id === 'string' && uuidRe.test(ev.entity_id)) {
              docMap.set(ev.entity_id, (docMap.get(ev.entity_id) ?? 0) + 1);
            }
            if (typeof ev.location_id === 'string' && uuidRe.test(ev.location_id)) {
              locMap.set(ev.location_id, (locMap.get(ev.location_id) ?? 0) + 1);
            }
            const qText = ev.metadata?.query?.trim();
            if (ev.event_type === 'search' && qText) {
              searchMap.set(qText, (searchMap.get(qText) ?? 0) + 1);
            }
          }
        }
        const topEntries = (m: Map<string, number>) =>
          Array.from(m.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, topN)
            .map(([id, count]) => ({ id, count }));
        return {
          data: {
            daily: Array.from(dailyMap.entries())
              .sort((a, b) => a[0].localeCompare(b[0]))
              .map(([date, count]) => ({ date, count })),
            top_doctors: topEntries(docMap),
            top_searches: Array.from(searchMap.entries())
              .sort((a, b) => b[1] - a[1])
              .slice(0, topN)
              .map(([queryText, count]) => ({ query: queryText, count })),
            top_locations: topEntries(locMap),
          },
          error: null,
        };
      }

      case 'agent_consume_quota': {
        const tokenId = String(rawArgs.p_token_id ?? '');
        const amount = Math.max(Number(rawArgs.p_amount ?? 1), 1);
        const cap = Math.max(Number(rawArgs.p_cap ?? 50), 1);
        if (!tokenId) return { data: false, error: null };
        const dayKey = nowIso.slice(0, 10);
        const usageRef = doc(db, 'agent_usage_daily', `${tokenId}_${dayKey}`);
        const allowed = await runTransaction(db, async (tx) => {
          const snap = await tx.get(usageRef);
          const used = Number(snap.data()?.used ?? 0);
          if (used + amount > cap) return false;
          tx.set(
            usageRef,
            {
              id: `${tokenId}_${dayKey}`,
              token_id: tokenId,
              date: dayKey,
              used: used + amount,
              updated_at: nowIso,
            },
            { merge: true }
          );
          return true;
        });
        trackFirestoreReads(1, 'rpc:agent_consume_quota');
        return { data: allowed, error: null };
      }

      default:
        return { data: null, error: null };
    }
  } catch (err) {
    if (isPermissionDenied(err)) {
      if (fn.startsWith('get_') || fn.startsWith('list_') || fn === 'is_admin') {
        return { data: fn === 'is_admin' ? false : [], error: null };
      }
      handleFirestoreError(err, OperationType.WRITE, `rpc/${fn}`);
    }
    return {
      data: null,
      error: { message: err instanceof Error ? err.message : String(err) },
    };
  }
}
