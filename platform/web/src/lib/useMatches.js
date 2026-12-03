import { useCallback } from 'react';
import { api } from './api';
import { useAsync, useDebounced } from './hooks';
import { useTournamentLive } from './live';

/** A tournament's matches, kept live: single-match updates are patched in, structural changes refetch. */
export function useMatches(tournamentId, slug, { onStructure } = {}) {
  const q = useAsync(() => api(`/tournaments/${tournamentId}/bracket`), [tournamentId]);
  const { setData, reload } = q;
  const refetch = useDebounced(() => { reload({ silent: true }); onStructure?.(); }, 250);
  const patch = useCallback(match => setData(d => (d ? { ...d, matches: d.matches.map(m => (m.id === match.id ? { ...m, ...match } : m)) } : d)), [setData]);
  useTournamentLive(slug, { onMatch: patch, onChange: refetch });
  return { ...q, matches: q.data?.matches || [], bracket: q.data, patch };
}
