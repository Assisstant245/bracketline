import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CalendarClock, CheckCheck, CheckCircle2, ChevronRight, Clock, Radio, Trash2, Trophy, UserPlus, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync, useDocumentTitle } from '../lib/hooks';
import { useNotifications } from '../lib/notifications';
import { useToast } from '../lib/toast';
import { timeAgo } from '../lib/format';
import { EmptyState, ErrorState, PageLoader, cx } from '../components/ui';
import { Hero, HeroButton } from '../components/MatchDay';

/** Pick an icon and colour from what the notification is about. */
function kind(n) {
  const t = `${n.type || ''} ${n.title || ''}`.toLowerCase();
  if (/reject|declin|cancel/.test(t)) return { Icon: XCircle, tone: 'bg-red-500/15 text-red-400' };
  if (/approv|accept|complete|champion|won/.test(t)) return { Icon: CheckCircle2, tone: 'bg-emerald-500/15 text-emerald-400' };
  if (/wait/.test(t)) return { Icon: Clock, tone: 'bg-sky-500/15 text-sky-300' };
  if (/start|live|score/.test(t)) return { Icon: Radio, tone: 'bg-orange-500/15 text-orange-300' };
  if (/schedul|match|assign/.test(t)) return { Icon: CalendarClock, tone: 'bg-amber-500/15 text-amber-300' };
  if (/invit|join|request|member|added/.test(t)) return { Icon: UserPlus, tone: 'bg-violet-500/15 text-violet-300' };
  if (/tournament|bracket/.test(t)) return { Icon: Trophy, tone: 'bg-amber-500/15 text-amber-300' };
  return { Icon: Bell, tone: 'bg-white/10 text-white' };
}

/** Notification centre: registration decisions, match schedule changes, results. */
export default function Notifications() {
  useDocumentTitle('Notifications');
  const nav = useNavigate();
  const toast = useToast();
  const [tab, setTab] = useState('all');
  const { setUnread, refresh } = useNotifications();
  const { data, error, loading, reload } = useAsync(() => api('/notifications'), []);

  if (loading && !data) return <PageLoader />;
  if (error) return <ErrorState error={error} retry={reload} />;
  const list = data.notifications;
  const unread = list.filter(n => !n.read).length;
  const shown = tab === 'unread' ? list.filter(n => !n.read) : list;

  const open = async n => {
    if (!n.read) { try { await api(`/notifications/${n.id}/read`, { method: 'POST', body: {} }); } catch { /* ignore */ } refresh(); }
    if (n.link) nav(n.link); else reload({ silent: true });
  };
  const readAll = async () => { try { await api('/notifications/read-all', { method: 'POST', body: {} }); setUnread(0); reload({ silent: true }); } catch (e) { toast.error(e.message); } };
  const clear = async () => { try { await api('/notifications', { method: 'DELETE' }); toast('Read notifications cleared'); reload({ silent: true }); } catch (e) { toast.error(e.message); } };

  return (
    <>
      <Hero eyebrow="Inbox" title="Notifications" subtitle={unread ? `${unread} unread` : 'You are all caught up'}
        actions={<><HeroButton solid icon={CheckCheck} disabled={!unread} onClick={readAll}>Mark all read</HeroButton><HeroButton icon={Trash2} disabled={unread === list.length} onClick={clear}>Clear read</HeroButton></>}>
        <div className="mt-6 inline-flex rounded-full bg-black/30 p-1 ring-1 ring-white/15" role="tablist" aria-label="Filter">
          {[['all', `All (${list.length})`], ['unread', `Unread (${unread})`]].map(([v, l]) => (
            <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={cx('rounded-full px-5 py-2 text-base font-semibold transition duration-200', tab === v ? 'bg-[#fff] text-red-600 shadow' : 'text-white/80 hover:text-white')}>{l}</button>
          ))}
        </div>
      </Hero>

      {shown.length === 0 ? (
        <EmptyState icon={Bell} title={tab === 'unread' ? 'Nothing unread' : 'No notifications yet'} text="You will be told here when a registration is decided, a match is scheduled, or a result is in." />
      ) : (
        <ul className="mx-auto max-w-4xl space-y-3">
          {shown.map((n, i) => {
            const { Icon, tone } = kind(n);
            return (
              <li key={n.id} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
                <button onClick={() => open(n)} className={cx('group lift relative flex w-full items-center gap-4 overflow-hidden rounded-3xl border p-4 text-left sm:p-5', n.read ? 'border-line bg-white' : 'border-accent/50 bg-accent-100')}>
                  {!n.read && <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-accent" />}
                  <span className={cx('flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl transition duration-300 group-hover:scale-110 group-hover:rotate-6', tone)}><Icon className="h-7 w-7" /></span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block text-lg text-ink', n.read ? 'font-semibold' : 'font-bold')}>{n.title}</span>
                    <span className="mt-0.5 block text-base text-muted">{n.message}</span>
                    <span className="mt-1 block text-sm text-slate-400">{timeAgo(n.createdAt)}</span>
                  </span>
                  {!n.read && <span aria-label="Unread" className="h-3 w-3 shrink-0 animate-pulse-live rounded-full bg-accent" />}
                  <ChevronRight className="h-5 w-5 shrink-0 text-muted transition group-hover:translate-x-1" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
