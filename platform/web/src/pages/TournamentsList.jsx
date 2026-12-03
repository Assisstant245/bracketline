import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Trophy } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAsync, useDocumentTitle } from '../lib/hooks';
import { SPORTS } from '../lib/format';
import { Button, EmptyState, ErrorState, Input, PageHeader, Select, Skeleton, cx } from '../components/ui';
import TournamentCard from '../components/TournamentCard';

export default function TournamentsList() {
  useDocumentTitle('Tournaments');
  const { isOrganizer, isScorekeeper } = useAuth();
  const scopes = isOrganizer
    ? [['mine', 'My tournaments'], ['public', 'All public']]
    : isScorekeeper ? [['scoring', 'Where I score'], ['public', 'All public']]
    : [['public', 'All public'], ['registered', 'My registrations']];
  const [scope, setScope] = useState(scopes[0][0]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [sport, setSport] = useState('');
  const { data, error, loading, reload } = useAsync(() => {
    const p = new URLSearchParams({ scope });
    if (q.trim()) p.set('q', q.trim());
    if (status) p.set('status', status);
    if (sport) p.set('sport', sport);
    return api(`/tournaments?${p}`);
  }, [scope, q, status, sport]);

  const filtered = q || status || sport;
  return (
    <>
      <PageHeader title="Tournaments" subtitle={isOrganizer ? 'Create and manage your tournaments.' : 'Find a tournament and register your team.'}
        actions={isOrganizer && <Button as={Link} to="/tournaments/new" icon={Plus}>Create tournament</Button>} />

      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="inline-flex rounded-xl bg-slate-200/70 p-1" role="tablist">
          {scopes.map(([v, l]) => (
            <button key={v} role="tab" aria-selected={scope === v} onClick={() => setScope(v)}
              className={cx('rounded-lg px-4 py-2 text-sm font-semibold transition', scope === v ? 'bg-white text-ink shadow' : 'text-muted hover:text-ink')}>{l}</button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_10rem_10rem] lg:w-[34rem]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input aria-label="Search" placeholder="Search by name or game" value={q} onChange={e => setQ(e.target.value)} className="!pl-9" />
          </div>
          <Select aria-label="Status" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">Any status</option><option value="registration_open">Registration open</option><option value="registration_closed">Registration closed</option><option value="upcoming">Upcoming</option>
            <option value="ongoing">Ongoing</option><option value="completed">Completed</option>{isOrganizer && <option value="draft">Draft</option>}
          </Select>
          <Select aria-label="Sport" value={sport} onChange={e => setSport(e.target.value)}>
            <option value="">All sports</option>{SPORTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </div>
      </div>

      {error ? <ErrorState error={error} retry={reload} />
        : loading && !data ? <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-64" />)}</div>
        : data.tournaments.length === 0 ? (
          <EmptyState icon={Trophy} title={filtered ? 'No tournaments match your filters' : scope === 'mine' ? 'You have no tournaments yet' : scope === 'registered' ? 'You are not registered in any tournament' : scope === 'scoring' ? 'No tournament has made you a scorekeeper yet' : 'No public tournaments yet'}
            text={filtered ? 'Clear the search or filters to see more.' : scope === 'mine' ? 'Create one to start adding teams and generating brackets.' : undefined}
            action={!filtered && scope === 'mine' ? <Button as={Link} to="/tournaments/new" icon={Plus}>Create tournament</Button> : filtered ? <Button variant="secondary" onClick={() => { setQ(''); setStatus(''); setSport(''); }}>Clear filters</Button> : null} />
        ) : <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{data.tournaments.map(t => <TournamentCard key={t.id} t={t} to={`/tournaments/${t.id}`} />)}</div>}
    </>
  );
}
