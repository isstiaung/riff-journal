import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { loadJournal, type Journal } from '../services/journal';
import { isSyncing, subscribeToQueue, syncPendingUploads } from '../services/offlineQueue';
import { deriveUploadStatus, type UploadStatus } from '../state/uploadStatus';

export type JournalView =
  | { status: 'loading' }
  | { status: 'ready'; journal: Journal; upload: UploadStatus };

/**
 * The journal for a tab screen: shows the cached copy at once, then loads from the API (falling
 * back to the cache) each time the screen is focused, and redraws from the cache whenever the upload queue changes, whichever
 * part of the app ran the sync. With syncOnFocus, queued riffs start uploading on focus.
 */
export function useJournal({ syncOnFocus = false }: { syncOnFocus?: boolean } = {}): JournalView {
  const [journal, setJournal] = useState<Journal | null>(null);
  const [syncing, setSyncing] = useState(isSyncing());
  const redrawTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async (network: boolean) => {
    try {
      const data = await loadJournal({ network });
      setJournal(data);
      return data;
    } catch (err) {
      console.warn('[journal] load failed', err);
      return null;
    }
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToQueue(() => {
      setSyncing(isSyncing());
      // Several queue changes land together during a sync; redraw once.
      if (redrawTimer.current) clearTimeout(redrawTimer.current);
      redrawTimer.current = setTimeout(() => refresh(false), 150);
    });
    // Dev builds only: redraw when the fixture data switch changes.
    const unsubscribeDev = __DEV__
      ? (require('../dev/devData') as typeof import('../dev/devData')).subscribeToDevData(() => refresh(false))
      : () => undefined;
    return () => {
      unsubscribe();
      unsubscribeDev();
      if (redrawTimer.current) clearTimeout(redrawTimer.current);
    };
  }, [refresh]);

  const hasJournal = useRef(false);
  hasJournal.current = journal !== null;

  useFocusEffect(
    useCallback(() => {
      // First visit: draw the cached copy straight away (one frame, no spinner), then ask the API,
      // which can take up to the request timeout on a bad connection.
      const first = hasJournal.current ? Promise.resolve() : refresh(false);
      first.then(() => refresh(true)).then((data) => {
        if (syncOnFocus && data && data.pendingCount > 0) syncPendingUploads().catch(() => undefined);
      });
    }, [refresh, syncOnFocus])
  );

  if (!journal) return { status: 'loading' };
  return {
    status: 'ready',
    journal,
    upload: deriveUploadStatus({
      pendingCount: journal.pendingCount,
      pendingError: journal.pendingError,
      syncing,
      offline: journal.offline,
    }),
  };
}
