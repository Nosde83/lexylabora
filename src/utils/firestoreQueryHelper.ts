import {
  onSnapshot,
  type DocumentData,
  type FirestoreError,
  type Query,
  type QuerySnapshot,
  type Unsubscribe,
} from 'firebase/firestore';

function isMissingIndexError(err: FirestoreError): boolean {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return code === 'failed-precondition' || msg.includes('requires an index');
}

/**
 * Subscribes to an indexed Firestore query (e.g. `where(...)` + `orderBy(...)` + `limit(...)`).
 * If Firestore reports `failed-precondition` because the composite index has not been deployed
 * or finished building yet, transparently falls back to `fallbackQuery` without interrupting the UI.
 */
export function subscribeWithIndexFallback<T = DocumentData>(
  primaryQuery: Query<T>,
  fallbackQuery: Query<T>,
  onNext: (snapshot: QuerySnapshot<T>) => void,
  onError?: (error: FirestoreError) => void
): Unsubscribe {
  let activeUnsub: Unsubscribe | null = null;
  let disposed = false;

  activeUnsub = onSnapshot(
    primaryQuery,
    onNext,
    (err) => {
      if (disposed) return;
      if (isMissingIndexError(err)) {
        if (activeUnsub) {
          activeUnsub();
          activeUnsub = null;
        }
        activeUnsub = onSnapshot(fallbackQuery, onNext, (fallbackErr) => {
          if (!disposed) onError?.(fallbackErr);
        });
        return;
      }
      onError?.(err);
    }
  );

  return () => {
    disposed = true;
    if (activeUnsub) {
      activeUnsub();
      activeUnsub = null;
    }
  };
}
