/**
 * Shadow-mode scoring (pure): how often did the agent's suggestion match the
 * human's final decision? Only human-decided items count.
 */
export type EntityType = 'reviews' | 'questions' | 'answers' | 'reports';
export type SuggestedAction = 'approve' | 'reject' | 'resolve' | 'dismiss';

export const ACTION_TO_STATUS: Record<SuggestedAction, string> = {
  approve: 'approved',
  reject: 'rejected',
  resolve: 'resolved',
  dismiss: 'dismissed',
};

export const PENDING_STATUS: Record<EntityType, string> = { reviews: 'pending', questions: 'pending', answers: 'pending', reports: 'open' };
export const ALLOWED_ACTIONS: Record<EntityType, SuggestedAction[]> = {
  reviews: ['approve', 'reject'],
  questions: ['approve', 'reject'],
  answers: ['approve', 'reject'],
  reports: ['resolve', 'dismiss'],
};

export type Sample = { type: EntityType; action: SuggestedAction; finalStatus: string | null; humanDecided: boolean };

export type Agreement = {
  type: EntityType;
  suggested: number;
  /** Human has made the final call. */
  decided: number;
  agree: number;
  /** Agent said approve/resolve, human said the opposite: the harmful miss. */
  falseApprove: number;
  /** Still waiting for a human (or the item changed outside the queue). */
  open: number;
  rate: number | null;
};

export const READY_MIN_SAMPLES = 50;
export const READY_MIN_RATE = 0.95;
export const READY_MAX_FALSE_APPROVE_RATE = 0.01;

const POSITIVE: SuggestedAction[] = ['approve', 'resolve'];

export function scoreAgreement(samples: Sample[]): Agreement[] {
  const types: EntityType[] = ['reviews', 'questions', 'answers', 'reports'];
  return types.map((type) => {
    let suggested = 0, decided = 0, agree = 0, falseApprove = 0;
    for (const s of samples) {
      if (s.type !== type) continue;
      suggested += 1;
      if (!s.humanDecided || !s.finalStatus || s.finalStatus === PENDING_STATUS[type]) continue;
      decided += 1;
      if (s.finalStatus === ACTION_TO_STATUS[s.action]) agree += 1;
      else if (POSITIVE.includes(s.action)) falseApprove += 1;
    }
    return { type, suggested, decided, agree, falseApprove, open: suggested - decided, rate: decided === 0 ? null : agree / decided };
  });
}

/** Autopilot is only worth considering with enough evidence and almost no harmful misses. */
export function autopilotReady(a: Agreement): boolean {
  return (
    a.decided >= READY_MIN_SAMPLES &&
    a.rate !== null &&
    a.rate >= READY_MIN_RATE &&
    a.falseApprove / a.decided <= READY_MAX_FALSE_APPROVE_RATE
  );
}
