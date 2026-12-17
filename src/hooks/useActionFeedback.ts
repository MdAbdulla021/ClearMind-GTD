import { useCallback, useEffect, useRef, useState } from 'react';

const COMPLETE_EXIT_MS = 280;
const COMPLETE_PULSE_MS = 320;
const DELETE_EXIT_MS = 260;

export function useActionFeedback() {
  const [completingIds, setCompletingIds] = useState<Record<string, boolean>>({});
  const [deletingIds, setDeletingIds] = useState<Record<string, boolean>>({});
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current = [];
    };
  }, []);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  }, []);

  const triggerComplete = useCallback(
    (id: string, onComplete: () => void, options?: { exitRow?: boolean }) => {
      const exitRow = options?.exitRow ?? true;
      if (completingIds[id] || deletingIds[id]) return;

      setCompletingIds((prev) => ({ ...prev, [id]: true }));

      if (exitRow) {
        schedule(() => {
          onComplete();
          setCompletingIds((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
        }, COMPLETE_EXIT_MS);
      } else {
        onComplete();
        schedule(() => {
          setCompletingIds((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
        }, COMPLETE_PULSE_MS);
      }
    },
    [completingIds, deletingIds, schedule]
  );

  const triggerDelete = useCallback(
    (id: string, onDelete: () => void) => {
      if (completingIds[id] || deletingIds[id]) return;

      setDeletingIds((prev) => ({ ...prev, [id]: true }));
      schedule(() => {
        onDelete();
        setDeletingIds((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }, DELETE_EXIT_MS);
    },
    [completingIds, deletingIds, schedule]
  );

  return {
    isCompleting: (id: string) => Boolean(completingIds[id]),
    isDeleting: (id: string) => Boolean(deletingIds[id]),
    triggerComplete,
    triggerDelete,
  };
}
