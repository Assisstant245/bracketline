import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Check, Copy, Crown, GitBranch, Radio, Settings2, Share2, Trophy, Users, CalendarClock, Swords, ListOrdered, MapPin, ScrollText, UserPlus } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAsync, useDebounced, useDocumentTitle } from '../lib/hooks';
import { useConnection, useTournamentLive } from '../lib/live';
import { fmtDate, fmtDateTime, publicUrl, sportName } from '../lib/format';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorState, PageLoader, SportChip, StatusBadge, cx } from '../components/ui';
import BracketView from '../components/BracketView';
import LiveMatchCard from '../components/LiveMatchCard';
import MatchPanel from '../components/MatchPanel';

const TABS = [['overview', 'Matches', Swords], ['bracket', 'Bracket', GitBranch], ['teams', 'Teams', Users], ['standings', 'Standings', ListOrdered]];

function Section({ icon: Icon, title, tone = 'text-accent', count, children }) {
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-ink"><Icon className={cx('h-5 w-5', tone)} />{title}{count != null && <span className="text-sm font-medium text-muted">({count})</span>}</h2>
      {children}
    </section>
  );
}

/** The shareable public page: no account needed, updates live. */
export default function PublicTournament({ slug }) {
  const { user, isParticipant } = useAuth();
  const conn = useConnection();
  const { data, error, loading, reload, setData } = useAsync(() => api(`/public/tournaments/${slug}`, { auth: false }), [slug]);
  const [tab, setTab] = useState('overview');
  const [selected, setSelected] = useState(null);
  const [copied, setCopied] = useState(false);
  const t = data?.tournament;
  useDocumentTitle(t?.name);

  const refetch = useDebounced(() => reload({ silent: true }), 250);
  const patch = useCallback(match => setData(d => (d ? { ...d, matches: d.matches.map(m => (m.id === match.id ? { ...m, ...match } : m)) } : d)), [setData]);
  useTournamentLive(slug, { onMatch: patch, onChange: refetch });

  const groups = useMemo(() => {
    const ms = (data?.matches || []).filter(m => !m.isBye && (m.status !== 'cancelled' || !!m.cancelReason));
    const byTime = (a, b) => (a.scheduledAt || '9999').localeCompare(b.scheduledAt || '9999');
    return {
      live: ms.filter(m => m.status === 'live' || m.status === 'paused'),
      upcoming: ms.filter(m => m.status === 'upcoming' && m.p1?.id && m.p2?.id).sort(byTime),
      cancelled: ms.filter(m => m.status === 'cancelled'),
      done: ms.filter(m => m.status === 'completed').sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || '')),
    };
  }, [data]);

  if (loading && !data) return <PageLoader />;
  if (error) return <div className="mx-auto max-w-2xl px-4 py-16"><ErrorState error={error} retry={reload} /></div>;

  const share = async () => {
    const url = publicUrl(slug);
    if (navigator.share) { try { await navigator.share({ title: t.name, url }); return; } catch { /* cancelled: fall back to copying */ } }
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt('Copy this link', url); }
  };
  const canManage = user && (user.role === 'admin' || user.id === t.organizerId);
  const sel = selected ? data.matches.find(m => m.id === selected) : null;
  const champion = data.champion;

  return (
    <>
      <section className="relative overflow-hidden bg-navy-950 text-white">
        {t.bannerUrl ? <img src={t.bannerUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" /> : <div className="absolute inset-0 bg-gradient-to-br from-navy-900 via-navy-700 to-accent/60" />}
        <div className="absolute inset-0 bg-gradient-to-t from-navy-950 via-navy-950/50 to-transparent" />
        <div className="relative mx-auto max-w-7xl px-4 pb-8 pt-12 sm:px-6 lg:px-8 lg:pt-16">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="flex items-end gap-5">
              <Avatar name={t.name} src={t.logoUrl} size="xl" className="border-4 border-white/90 shadow-xl" />
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2"><StatusBadge status={t.status} /><SportChip sport={t.sport} label={sportName(t)} /><Badge tone="slate">{t.format === 'double' ? 'Double elimination' : 'Single elimination'}</Badge></div>
                <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t.name}</h1>
                <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-300">
                  <span>Organized by {t.organizerName}{t.organizationName ? ` · ${t.organizationName}` : ''}</span>
                  {t.venue && <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" />{t.venue}</span>}
                  {t.startDate && <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4" />{fmtDate(t.startDate)}{t.endDate ? ` – ${fmtDate(t.endDate)}` : ''}</span>}
                  <span className="flex items-center gap-1.5"><Users className="h-4 w-4" />{t.participantCount} {t.participantType === 'individual' ? 'players' : 'teams'}</span>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={conn === 'live' ? 'green' : 'slate'} dot={conn === 'live'}>{conn === 'live' ? 'Live updates' : 'Connecting…'}</Badge>
              <Button variant="success" icon={copied ? Check : navigator.share ? Share2 : Copy} onClick={share}>{copied ? 'Link copied' : 'Share'}</Button>
              {canManage && <Button as={Link} to={`/tournaments/${t.id}`} variant="secondary" icon={Settings2}>Manage</Button>}
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {champion && (
          <div className="relative mb-8 overflow-hidden rounded-2xl bg-gradient-to-r from-amber-400 to-amber-300 p-6 text-navy-950 shadow-card">
            <Crown className="absolute -right-4 -top-4 h-32 w-32 rotate-12 text-white/30" />
            <div className="relative flex items-center gap-5">
              <Avatar name={champion.name} src={champion.logoUrl} size="xl" className="border-4 border-white/70" />
              <div><p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-widest"><Trophy className="h-4 w-4" />Champion</p><p className="text-3xl font-extrabold">{champion.name}</p>
                {champion.players?.length > 0 && <p className="mt-1 text-sm font-medium opacity-80">{champion.players.map(p => p.name).join(' · ')}</p>}</div>
            </div>
          </div>
        )}
        {t.description && <p className="mb-6 max-w-3xl whitespace-pre-line text-slate-700">{t.description}</p>}
        {(t.registrationOpen || t.rules) && (
          <div className="mb-8 grid gap-4 lg:grid-cols-2">
            {t.registrationOpen && (
              <Card className="flex flex-wrap items-center justify-between gap-4 border-accent/40 bg-accent-100/30 p-5">
                <div><p className="flex items-center gap-2 text-sm font-bold text-ink"><UserPlus className="h-4 w-4 text-accent" />Registration is open</p>
                  <p className="mt-0.5 text-sm text-muted">{t.participantCount}/{t.maxParticipants} places taken{t.registrationDeadline ? ` · closes ${fmtDateTime(t.registrationDeadline)}` : ''}{t.participantType !== 'individual' ? ` · ${t.minPlayers}–${t.maxPlayers} players per team` : ''}</p></div>
                {t.registrationType === 'organizer' ? <Badge tone="slate">Organizer adds teams</Badge>
                  : user ? (isParticipant || user.role === 'organizer') && <Button as={Link} to={`/tournaments/${t.id}/register`} icon={UserPlus}>Register a team</Button>
                  : <Button as={Link} to="/login" state={{ from: `/tournaments/${t.slug}` }} icon={UserPlus}>Sign in to register</Button>}
              </Card>
            )}
            {t.rules && (
              <Card className="p-5"><h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-ink"><ScrollText className="h-4 w-4 text-accent" />Rules</h2><p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{t.rules}</p></Card>
            )}
          </div>
        )}

        <div className="scroll-thin mb-6 flex gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1 sm:inline-flex" role="tablist">
          {TABS.map(([v, l, Icon]) => (
            <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)}
              className={cx('flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition', tab === v ? 'bg-white text-ink shadow' : 'text-muted hover:text-ink')}><Icon className="h-4 w-4" />{l}</button>
          ))}
        </div>

        {tab === 'overview' && (
          !t.hasBracket ? (
            <EmptyState icon={GitBranch} title="The bracket is not ready yet" text={t.registrationOpen ? 'Registration is open. Check back once teams are locked in.' : 'Matches will appear here as soon as the organizer generates the bracket.'} />
          ) : (
            <div className="space-y-10">
              {groups.live.length > 0 && <Section icon={Radio} tone="text-live" title="Live now" count={groups.live.length}>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{groups.live.map(m => <LiveMatchCard key={m.id} m={{ ...m, sport: t.sport }} onClick={() => setSelected(m.id)} />)}</div></Section>}
              <Section icon={CalendarClock} title="Upcoming" count={groups.upcoming.length}>
                {groups.upcoming.length === 0 ? <p className="text-sm text-muted">No upcoming matches right now.</p>
                  : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{groups.upcoming.map(m => <LiveMatchCard key={m.id} m={{ ...m, sport: t.sport }} onClick={() => setSelected(m.id)} />)}</div>}
              </Section>
              {groups.cancelled.length > 0 && <Section icon={CalendarClock} tone="text-slate-400" title="Cancelled" count={groups.cancelled.length}>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{groups.cancelled.map(m => <LiveMatchCard key={m.id} m={{ ...m, sport: t.sport }} onClick={() => setSelected(m.id)} />)}</div></Section>}
              <Section icon={Check} tone="text-emerald-600" title="Results" count={groups.done.length}>
                {groups.done.length === 0 ? <p className="text-sm text-muted">No matches have finished yet.</p>
                  : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{groups.done.map(m => <LiveMatchCard key={m.id} m={{ ...m, sport: t.sport }} onClick={() => setSelected(m.id)} />)}</div>}
              </Section>
            </div>
          )
        )}

        {tab === 'bracket' && (t.hasBracket ? <BracketView matches={data.matches} sport={t.sport} format={t.format} onSelect={m => setSelected(m.id)} /> : <EmptyState icon={GitBranch} title="No bracket yet" text="The bracket appears when the tournament starts." />)}

        {tab === 'teams' && (data.participants.length === 0 ? <EmptyState icon={Users} title="No registrations yet" /> : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.participants.map(p => (
              <Card key={p.id} className="p-4">
                <div className="flex items-center gap-3"><Avatar name={p.name} src={p.logoUrl} size="md" /><div className="min-w-0"><p className="truncate font-bold text-ink">{p.name}</p><p className="text-xs text-muted">Seed {p.seed}{champion?.id === p.id ? ' · 🏆 Champion' : ''}</p></div></div>
                {t.participantType !== 'individual' && p.players.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">{p.players.map(x => <li key={x.id} className="flex justify-between gap-2"><span className="truncate text-slate-700">{x.name}</span><span className="shrink-0 text-xs text-muted">{x.role || (x.jerseyNumber != null ? `#${x.jerseyNumber}` : '')}</span></li>)}</ul>
                )}
              </Card>
            ))}
          </div>
        ))}

        {tab === 'standings' && (
          <Card className="overflow-hidden">
            <CardHeader title="Standings" subtitle="From completed matches" />
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[30rem] text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-muted"><tr><th className="px-5 py-2.5 text-left">#</th><th className="px-2 py-2.5 text-left">Team</th><th className="px-2 py-2.5 text-center">P</th><th className="px-2 py-2.5 text-center">W</th><th className="px-2 py-2.5 text-center">L</th><th className="px-5 py-2.5 text-right">+/−</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {data.stats.standings.map((r, i) => (
                    <tr key={r.participantId}><td className="px-5 py-2.5 font-bold text-muted">{i + 1}</td>
                      <td className="px-2 py-2.5"><span className="flex items-center gap-2.5"><Avatar name={r.name} src={r.logoUrl} size="xs" /><span className="font-semibold text-ink">{r.name}</span>{champion?.id === r.participantId && <Crown className="h-4 w-4 text-amber-500" />}</span></td>
                      <td className="px-2 py-2.5 text-center tabular-nums">{r.played}</td><td className="px-2 py-2.5 text-center font-bold tabular-nums text-emerald-600">{r.wins}</td><td className="px-2 py-2.5 text-center tabular-nums">{r.losses}</td>
                      <td className="px-5 py-2.5 text-right font-semibold tabular-nums">{r.pointsFor - r.pointsAgainst > 0 ? '+' : ''}{r.pointsFor - r.pointsAgainst}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
      {sel && <MatchPanel match={{ ...sel, tournamentName: t.name }} sport={t.sport} manage={!!canManage} canScore={sel.scorekeeper?.id === user?.id} onClose={() => setSelected(null)} onChanged={patch} />}
    </>
  );
}
