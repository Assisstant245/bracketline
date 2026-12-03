import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Trophy, Users, Radio, UserRound, Settings, LogOut, Menu, X, Globe, Wifi, Search, Bell, ShieldCheck, ClipboardCheck } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useConnection } from '../lib/live';
import { useNotifications } from '../lib/notifications';
import { Avatar, Button, cx } from './ui';

export function Logo({ light = true, size = 'md' }) {
  const s = size === 'lg' ? 'h-12 w-12' : 'h-9 w-9';
  return (
    <span className="flex items-center gap-2.5">
      <svg viewBox="0 0 100 100" className={s} aria-hidden>
        <rect width="100" height="100" rx="22" fill={light ? '#ff3b24' : '#140807'} />
        <g fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" transform="translate(12 14) scale(.74)">
          <path d="M0 10H25V20M0 30H25V20M25 20H50V45M0 70H25V80M0 90H25V80M25 80H50V55M50 45V55M50 50H84" />
        </g>
        <circle cx="85" cy="51" r="7" fill="#ffd23f" />
      </svg>
      <span className={cx('text-xl font-extrabold tracking-tight', light ? 'text-white' : 'text-navy-900')}>Bracketline</span>
    </span>
  );
}

const NAV = {
  organizer: [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/tournaments', label: 'My tournaments', icon: Trophy },
    { to: '/teams', label: 'Teams & players', icon: Users },
    { to: '/live', label: 'Live scores', icon: Radio, live: true },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: true },
    { to: '/profile', label: 'Profile', icon: UserRound },
    { to: '/settings', label: 'Settings', icon: Settings },
  ],
  participant: [
    { to: '/dashboard', label: 'My dashboard', icon: LayoutDashboard },
    { to: '/tournaments', label: 'Find tournaments', icon: Search },
    { to: '/teams', label: 'My teams', icon: Users },
    { to: '/live', label: 'Live scores', icon: Radio, live: true },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: true },
    { to: '/profile', label: 'Profile', icon: UserRound },
    { to: '/settings', label: 'Settings', icon: Settings },
  ],
  scorekeeper: [
    { to: '/dashboard', label: 'My matches', icon: ClipboardCheck },
    { to: '/live', label: 'Live scores', icon: Radio, live: true },
    { to: '/tournaments', label: 'Tournaments', icon: Trophy },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: true },
    { to: '/profile', label: 'Profile', icon: UserRound },
    { to: '/settings', label: 'Settings', icon: Settings },
  ],
};
NAV.admin = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/admin', label: 'Administration', icon: ShieldCheck },
  ...NAV.organizer.slice(1),
];

const ROLE_STYLE = {
  organizer: { tag: 'Organizer workspace', pill: 'bg-accent/20 text-orange-300', dot: 'bg-orange-300', active: 'bg-accent text-white shadow-lg shadow-accent/20' },
  admin: { tag: 'Admin workspace', pill: 'bg-violet-500/20 text-violet-300', dot: 'bg-violet-300', active: 'bg-violet-600 text-white shadow-lg shadow-violet-600/20' },
  participant: { tag: 'Participant', pill: 'bg-neon/15 text-neon', dot: 'bg-neon', active: 'bg-neon text-navy-950 shadow-lg shadow-neon/20' },
  scorekeeper: { tag: 'Scorekeeper', pill: 'bg-amber-400/15 text-amber-300', dot: 'bg-amber-300', active: 'bg-amber-400 text-navy-950 shadow-lg shadow-amber-400/20' },
};

function Sidebar({ onNavigate }) {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const conn = useConnection();
  const { unread } = useNotifications();
  const items = NAV[user.role] || NAV.participant;
  const style = ROLE_STYLE[user.role] || ROLE_STYLE.participant;
  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-navy-950 via-navy-950 to-navy-900 text-slate-300">
      <div className="flex h-16 items-center px-5"><Link to="/dashboard" onClick={onNavigate}><Logo /></Link></div>
      <div className="px-5 pb-2">
        <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold uppercase tracking-wider', style.pill)}>
          <span className={cx('h-1.5 w-1.5 rounded-full', style.dot)} />{style.tag}
        </span>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label="Main">
        {items.map(({ to, label, icon: Icon, live, badge }) => (
          <NavLink key={to} to={to} onClick={onNavigate}
            className={({ isActive }) => cx('group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition', isActive ? style.active : 'hover:translate-x-0.5 hover:bg-navy-800 hover:text-white')}>
            <Icon className="h-[18px] w-[18px] transition group-hover:scale-110" />
            <span className="flex-1">{label}</span>
            {live && <span className="h-2 w-2 animate-pulse-live rounded-full bg-live" aria-hidden />}
            {badge && unread > 0 && <span className="min-w-5 rounded-full bg-live px-1.5 py-0.5 text-center text-xs font-bold leading-none text-white" aria-label={`${unread} unread`}>{unread > 99 ? '99+' : unread}</span>}
          </NavLink>
        ))}
        <div className="my-3 border-t border-navy-800" />
        <NavLink to="/explore" onClick={onNavigate} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold hover:bg-navy-800 hover:text-white">
          <Globe className="h-[18px] w-[18px]" /> Public site
        </NavLink>
      </nav>
      <div className="border-t border-navy-800 p-3">
        <div className="mb-2 flex items-center gap-1.5 px-1 text-xs font-medium text-slate-500">
          <Wifi className={cx('h-3.5 w-3.5', conn === 'live' ? 'text-neon' : 'text-amber-400')} />
          {conn === 'live' ? 'Real-time connected' : 'Connecting…'}
        </div>
        <div className="flex items-center gap-3 rounded-xl bg-navy-900 p-2.5">
          <Avatar name={user.name} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">{user.name}</p>
            <p className="truncate text-xs capitalize text-slate-400">{user.role}</p>
          </div>
          <button onClick={() => { logout(); nav('/login'); }} aria-label="Log out" title="Log out" className="rounded-lg p-2 text-slate-400 hover:bg-navy-800 hover:text-white"><LogOut className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );
}

/** Floating pill navigation for phones: round icon buttons, the current one is white. */
function BottomNav() {
  const { user } = useAuth();
  const { unread } = useNotifications();
  const items = [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Home' },
    { to: '/tournaments', icon: Trophy, label: 'Tournaments' },
    { to: '/live', icon: Radio, label: 'Live', live: true },
    { to: '/notifications', icon: Bell, label: 'Notifications', badge: unread > 0 },
  ];
  return (
    <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent px-4 pb-4 pt-8 lg:hidden">
      <div className="flex items-center gap-2 rounded-full bg-navy-900/90 p-1.5 shadow-2xl shadow-black/40 ring-1 ring-white/10 backdrop-blur">
        {items.map(({ to, icon: Icon, label, live, badge }) => (
          <NavLink key={to} to={to} aria-label={label} className={({ isActive }) => cx('relative flex h-12 w-12 items-center justify-center rounded-full transition duration-300', isActive ? 'scale-105 bg-[#fff] text-navy-950' : 'bg-white/10 text-white hover:bg-white/20')}>
            <Icon className="h-5 w-5" />
            {live && <span className="absolute right-2.5 top-2.5 h-2 w-2 animate-pulse-live rounded-full bg-live" />}
            {badge && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-live ring-2 ring-navy-900" />}
          </NavLink>
        ))}
      </div>
      <NavLink to="/profile" aria-label="Profile" className={({ isActive }) => cx('rounded-full p-0.5 shadow-2xl shadow-black/40 ring-2 transition', isActive ? 'ring-white' : 'ring-white/20')}>
        <Avatar name={user.name} src={user.avatarUrl} size="md" className="!rounded-full" />
      </NavLink>
    </nav>
  );
}

/** Signed-in shell: fixed sidebar on desktop, slide-over drawer on phones and tablets. Pass children, or use as a route element. */
export default function Layout({ children }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { unread } = useNotifications();
  useEffect(() => setOpen(false), [pathname]);
  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block"><Sidebar /></aside>

      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-navy-800 bg-navy-950 px-4 lg:hidden">
        <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-lg p-2 text-white hover:bg-navy-800"><Menu className="h-5 w-5" /></button>
        <Link to="/dashboard"><Logo /></Link>
        <Link to="/notifications" aria-label="Notifications" className="relative rounded-lg p-2 text-white hover:bg-navy-800">
          <Bell className="h-5 w-5" />
          {unread > 0 && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-live ring-2 ring-navy-950" />}
        </Link>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-navy-950/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] animate-slide-left shadow-2xl">
            <button onClick={() => setOpen(false)} aria-label="Close menu" className="absolute right-3 top-3 z-10 rounded-lg p-2 text-slate-300 hover:bg-navy-800"><X className="h-5 w-5" /></button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <BottomNav />

      <main className="pb-28 lg:pb-0 lg:pl-64">
        <div key={pathname} className="page-enter mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children ?? <Outlet />}</div>
      </main>
    </div>
  );
}

/** Header for pages anybody can open (explore, public tournament pages). */
export function PublicLayout({ children }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen bg-surface">
      <header className="sticky top-0 z-20 border-b border-navy-800 bg-navy-950">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/explore"><Logo /></Link>
          <nav className="flex items-center gap-2">
            <span className="hidden sm:inline-flex"><Button as={Link} to="/explore" variant="ghost" size="md" className="!text-slate-300 hover:!bg-navy-800 hover:!text-white">Explore</Button></span>
            {user
              ? <Button as={Link} to="/dashboard" size="md">Dashboard</Button>
              : <><Button as={Link} to="/login" variant="ghost" size="md" className="!h-10 !px-3 !text-slate-300 hover:!bg-navy-800 hover:!text-white sm:!h-11 sm:!px-5">Sign in</Button><Button as={Link} to="/login?mode=register" size="md" className="!h-10 !px-4 sm:!h-11 sm:!px-5">Get started</Button></>}
          </nav>
        </div>
      </header>
      <div key={pathname} className="page-enter">{children ?? <Outlet />}</div>
      <footer className="mt-16 border-t border-line py-8 text-center text-sm text-muted">Bracketline · tournament management and live scores</footer>
    </div>
  );
}
