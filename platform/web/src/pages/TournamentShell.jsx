import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Building2, CalendarDays, ClipboardList, Copy, ExternalLink, GitBranch, MapPin, Settings2, Swords, LayoutGrid, Users, UserPlus } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { useAsync, useDocumentTitle } from '../lib/hooks';
import { useTournamentLive } from '../lib/live';
import { useToast } from '../lib/toast';
import { fmtDate, publicUrl, sportName } from '../lib/format';
import { Avatar, Badge, Button, ErrorState, PageLoader, SportChip, StatusBadge, cx } from '../components/ui';

/** Header + tab bar shared by every page of one tournament. Child pages read the tournament with useOutletContext(). */
export default function TournamentShell() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const toast = useToast();
  const { isScorekeeper } = useAuth();
  const { data, error, loading, reload } = useAsync(() => api(`/tournaments/${id}`), [id]);
  const t = data?.tournament;
  useDocumentTitle(t?.name);
  useTournamentLive(t?.slug, { onChange: () => reload({ silent: true }) });
  useEffect(() => { reload({ silent: true }); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !t) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={reload} />;

  const copy = async () => {
    try { await navigator.clipboard.writeText(publicUrl(t.slug)); toast('Public link copied'); }
    catch { toast.info(publicUrl(t.slug)); }
  };
  const tabs = [
    { to: '', label: 'Overview', icon: LayoutGrid, end: true },
    { to: 'teams', label: t.participantType === 'individual' ? 'Players' : 'Teams', icon: Users },
    ...(!isScorekeeper ? [{ to: 'registrations', label: t.canManage ? 'Registrations' : 'My registration', icon: ClipboardList, badge: t.canManage ? t.pendingCount : 0 }] : []),
    { to: 'bracket', label: 'Bracket', icon: GitBranch },
    { to: 'matches', label: 'Matches', icon: Swords },
    ...(t.canManage ? [{ to: 'edit', label: 'Settings', icon: Settings2 }] : []),
  ];

  return (
    <>
      <Link to="/tournaments" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline"><ArrowLeft className="h-4 w-4" />All tournaments</Link>
      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
        <div className="relative h-32 bg-gradient-to-br from-navy-900 via-navy-700 to-accent sm:h-40">
          {t.bannerUrl && <img src={t.bannerUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />}
          <div className="absolute inset-0 bg-gradient-to-t from-navy-950/70 to-transparent" />
        </div>
        <div className="relative px-5 pb-0 sm:px-6">
          <div className="-mt-10 flex flex-wrap items-end justify-between gap-4">
            <Avatar name={t.name} src={t.logoUrl} size="xl" className="border-4 border-white shadow-lg" />
            <div className="flex flex-wrap gap-2 pb-1">
              {!t.canManage && t.registrationOpen && !isScorekeeper && <Button as={Link} to="register" size="sm" icon={UserPlus}>Register your team</Button>}
              {t.isPublic && t.status !== 'draft' && <Button variant="secondary" size="sm" icon={Copy} onClick={copy}>Copy public link</Button>}
              {t.isPublic && t.status !== 'draft' && <Button as={Link} to={`/tournaments/${t.slug}`} variant="secondary" size="sm" icon={ExternalLink}>Public page</Button>}
            </div>
          </div>
          <div className="mt-3">
            <h1 className="text-xl font-extrabold tracking-tight text-ink sm:text-2xl">{t.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusBadge status={t.status} />
              <SportChip sport={t.sport} label={sportName(t)} />
              <Badge tone="slate">{t.format === 'double' ? 'Double elimination' : 'Single elimination'}</Badge>
              {!t.isPublic && <Badge tone="amber">Private</Badge>}
              {t.organizationName && <span className="flex items-center gap-1 text-xs text-muted"><Building2 className="h-3.5 w-3.5" />{t.organizationName}</span>}
              {t.venue && <span className="flex items-center gap-1 text-xs text-muted"><MapPin className="h-3.5 w-3.5" />{t.venue}</span>}
              {t.startDate && <span className="flex items-center gap-1 text-xs text-muted"><CalendarDays className="h-3.5 w-3.5" />{fmtDate(t.startDate)}{t.endDate ? ` – ${fmtDate(t.endDate)}` : ''}</span>}
            </div>
          </div>
          <nav className="scroll-thin -mb-px mt-5 flex gap-1 overflow-x-auto" aria-label="Tournament sections">
            {tabs.map(({ to, label, icon: Icon, end, badge }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => cx('flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition', isActive ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink')}>
                <Icon className="h-4 w-4" />{label}{badge > 0 && <span className="rounded-full bg-live px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">{badge}</span>}
              </NavLink>
            ))}
          </nav>
        </div>
      </div>
      <div className="mt-6"><Outlet context={{ t, reload, canManage: t.canManage }} /></div>
    </>
  );
}
