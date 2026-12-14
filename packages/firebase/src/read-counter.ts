/**
 * Dev-mode Firestore read-budget tracker for Spark plan discipline (50K reads/day).
 * Never logs personal health data or PII — tracks only numeric counts and collection labels.
 */

const SESSION_WARN_THRESHOLD = 40;

type ReadBudgetState = {
  totalReads: number;
  byLabel: Record<string, number>;
  warned: boolean;
};

const state: ReadBudgetState = {
  totalReads: 0,
  byLabel: {},
  warned: false,
};

const isDev = process.env.NODE_ENV === 'development';

export function trackFirestoreReads(count: number, label: string): void {
  if (!isDev || count <= 0) return;
  state.totalReads += count;
  state.byLabel[label] = (state.byLabel[label] ?? 0) + count;

  if (typeof window !== 'undefined') {
    (window as Window & { __vytanexaReadBudget?: ReadBudgetState }).__vytanexaReadBudget = {
      ...state,
      byLabel: { ...state.byLabel },
    };
  }

  if (!state.warned && state.totalReads > SESSION_WARN_THRESHOLD) {
    state.warned = true;
    console.warn(
      `[Vytanexa Spark Budget] Session Firestore reads reached ${state.totalReads} (> ${SESSION_WARN_THRESHOLD}). Breakdown:`,
      state.byLabel
    );
  }
}

export function getDevReadBudget(): ReadBudgetState {
  return {
    totalReads: state.totalReads,
    byLabel: { ...state.byLabel },
    warned: state.warned,
  };
}

export function resetDevReadBudget(): void {
  state.totalReads = 0;
  state.byLabel = {};
  state.warned = false;
}
