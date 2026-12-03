import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, KeyRound, LogOut, Wifi } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useDocumentTitle } from '../lib/hooks';
import { useConnection } from '../lib/live';
import { useToast } from '../lib/toast';
import { Button, Field, Input, cx } from '../components/ui';
import { Hero } from '../components/MatchDay';

function Panel({ icon: Icon, title, children, className }) {
  return (
    <section className={cx('animate-fade-up rounded-3xl border border-line bg-white p-6', className)}>
      <h2 className="font-display mb-5 flex items-center gap-3 text-2xl text-ink"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent"><Icon className="h-5 w-5" /></span>{title}</h2>
      {children}
    </section>
  );
}

export default function Settings() {
  useDocumentTitle('Settings');
  const toast = useToast();
  const nav = useNavigate();
  const { logout } = useAuth();
  const conn = useConnection();
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState({});
  const [hour12, setHour12] = useState(() => { try { return localStorage.getItem('bl_hour12') !== '0'; } catch { return true; } });

  const changePassword = async e => {
    e.preventDefault();
    if (pw.newPassword !== pw.confirm) return setErr({ confirm: 'The passwords do not match' });
    setBusy(true); setErr({});
    try {
      await api('/auth/me/password', { method: 'PUT', body: { currentPassword: pw.currentPassword, newPassword: pw.newPassword } });
      toast('Password changed'); setPw({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (x) { setErr(Object.keys(x.fields || {}).length ? x.fields : { _: x.message }); } finally { setBusy(false); }
  };
  const setClock = v => { setHour12(v); try { localStorage.setItem('bl_hour12', v ? '1' : '0'); } catch { /* storage blocked */ } toast('Preference saved'); };

  return (
    <>
      <Hero eyebrow="Account" title="Settings" subtitle="Preferences and security." />
      <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-2">
        <Panel icon={Clock} title="Preferences">
          <p className="mb-2 text-base font-semibold text-ink">Time format</p>
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-black/30 p-1.5" role="radiogroup" aria-label="Time format">
            {[[true, '12-hour', '3:30 PM'], [false, '24-hour', '15:30']].map(([v, l, ex]) => (
              <button key={l} role="radio" aria-checked={hour12 === v} onClick={() => setClock(v)} className={cx('rounded-xl px-3 py-3 text-center transition duration-200', hour12 === v ? 'bg-accent text-white shadow-lg shadow-black/30' : 'text-muted hover:bg-white/5 hover:text-ink')}>
                <span className="block text-base font-bold">{l}</span><span className="block text-sm opacity-80">{ex}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-muted">Used for match schedules on this device.</p>
          <div className="mt-6 flex items-center justify-between gap-4 rounded-2xl bg-slate-50 p-4">
            <div className="flex items-center gap-3">
              <span className={cx('flex h-11 w-11 items-center justify-center rounded-xl', conn === 'live' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-300')}><Wifi className="h-5 w-5" /></span>
              <div><p className="text-base font-semibold text-ink">Real-time updates</p><p className="text-sm text-muted">Scores refresh instantly while connected.</p></div>
            </div>
            <span className={cx('inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm font-bold', conn === 'live' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300')}>
              <span className={cx('h-2 w-2 rounded-full bg-current', conn === 'live' && 'animate-pulse-live')} />{conn === 'live' ? 'Connected' : 'Connecting…'}
            </span>
          </div>
        </Panel>

        <Panel icon={KeyRound} title="Change password">
          <form onSubmit={changePassword} noValidate className="space-y-4">
            <Field label="Current password" error={err.currentPassword}>{i => <Input id={i} type="password" autoComplete="current-password" value={pw.currentPassword} onChange={e => setPw(x => ({ ...x, currentPassword: e.target.value }))} error={err.currentPassword} />}</Field>
            <Field label="New password" error={err.newPassword} hint="At least 8 characters">{i => <Input id={i} type="password" autoComplete="new-password" value={pw.newPassword} onChange={e => setPw(x => ({ ...x, newPassword: e.target.value }))} error={err.newPassword} />}</Field>
            <Field label="Confirm new password" error={err.confirm}>{i => <Input id={i} type="password" autoComplete="new-password" value={pw.confirm} onChange={e => setPw(x => ({ ...x, confirm: e.target.value }))} error={err.confirm} />}</Field>
            {err._ && <p role="alert" className="text-base font-medium text-live">{err._}</p>}
            <div className="flex justify-end"><Button type="submit" size="lg" loading={busy} disabled={!pw.currentPassword || !pw.newPassword}>Update password</Button></div>
          </form>
        </Panel>

        <Panel icon={LogOut} title="Session" className="lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-base text-muted">Sign out of Bracketline on this device.</p>
            <Button variant="danger" size="lg" icon={LogOut} onClick={() => { logout(); nav('/login'); }}>Log out</Button>
          </div>
        </Panel>
      </div>
    </>
  );
}
