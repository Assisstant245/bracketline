import { useState } from 'react';
import { Navigate, useLocation, useSearchParams, Link } from 'react-router-dom';
import { Zap, Share2, Radio, ShieldCheck, Users, ClipboardCheck, Info } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useDocumentTitle } from '../lib/hooks';
import { Button, Field, Input, cx } from '../components/ui';
import { Logo } from '../components/Layout';

const ROLES = [
  { value: 'participant', title: 'Participant', text: 'Create teams, register for tournaments and follow your matches', icon: Users },
  { value: 'scorekeeper', title: 'Scorekeeper', text: 'Enter live scores for the matches an organizer assigns to you', icon: ClipboardCheck },
];
const FEATURES = [
  [Zap, 'Brackets in one click', 'Single and double elimination with byes, seeding and grand final reset.'],
  [Radio, 'Real-time scores', 'Every point appears on the public page the moment you save it.'],
  [Share2, 'Share with a link', 'Every tournament gets a public page. No account needed to watch.'],
  [ShieldCheck, 'Organizer-only control', 'Only authorized organizers can change scores. Everything is logged.'],
];

export default function AuthPage() {
  const { user, login, register } = useAuth();
  const loc = useLocation();
  const [params] = useSearchParams();
  const [mode, setMode] = useState(params.get('mode') === 'register' ? 'register' : 'login');
  const [f, setF] = useState({ name: '', email: '', password: '', role: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState({ fields: {}, message: '' });
  useDocumentTitle(mode === 'login' ? 'Sign in' : 'Create account');

  if (user) return <Navigate to={loc.state?.from || '/dashboard'} replace />;

  const set = (k, v) => { setF(x => ({ ...x, [k]: v })); setErr(e => (e.fields[k] ? { ...e, fields: { ...e.fields, [k]: undefined } } : e)); };
  const submit = async e => {
    e.preventDefault();
    if (mode === 'register' && !f.role) { setErr({ fields: { role: 'Choose participant or scorekeeper' }, message: '' }); return; }
    setBusy(true); setErr({ fields: {}, message: '' });
    try {
      if (mode === 'login') await login(f.email, f.password);
      else await register(f);
    } catch (x) { setErr({ fields: x.fields || {}, message: x.message }); } finally { setBusy(false); }
  };
  const fe = k => err.fields[k];

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-navy-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-accent/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-neon/10 blur-3xl" />
        <Link to="/explore" className="relative"><Logo size="lg" /></Link>
        <div className="relative">
          <h1 className="max-w-md text-4xl font-extrabold leading-tight tracking-tight">Run tournaments without spreadsheets.</h1>
          <p className="mt-4 max-w-md text-slate-400">Create brackets automatically, update live scores and share results with everyone through one public link.</p>
          <ul className="mt-10 space-y-5">
            {FEATURES.map(([Icon, t, d]) => (
              <li key={t} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-800 text-neon"><Icon className="h-5 w-5" /></span>
                <div><p className="font-semibold">{t}</p><p className="text-sm text-slate-400">{d}</p></div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-500">Football · Cricket · Basketball · Tennis · Badminton · PUBG · Valorant · CS2 · Dota 2 · Custom</p>
      </aside>

      <main className="flex items-center justify-center bg-surface px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden"><Link to="/explore"><Logo light={false} /></Link></div>
          <h2 className="text-2xl font-extrabold tracking-tight text-ink">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <p className="mt-1 text-sm text-muted">{mode === 'login' ? 'Sign in to manage your tournaments.' : 'It only takes a minute.'}</p>

          <div className="mt-6 grid grid-cols-2 rounded-xl bg-slate-200/70 p-1" role="tablist">
            {['login', 'register'].map(m => (
              <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setErr({ fields: {}, message: '' }); }}
                className={cx('rounded-lg py-2 text-sm font-semibold transition', mode === m ? 'bg-white text-ink shadow' : 'text-muted hover:text-ink')}>
                {m === 'login' ? 'Sign in' : 'Register'}
              </button>
            ))}
          </div>

          <form onSubmit={submit} noValidate className="mt-6 space-y-4">
            {mode === 'register' && (
              <>
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold text-ink">I am a…</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {ROLES.map(r => (
                      <label key={r.value} className={cx('flex cursor-pointer flex-col gap-1 rounded-xl border-2 p-3 transition', f.role === r.value ? 'border-accent bg-accent-100/60' : 'border-line bg-white hover:border-slate-300')}>
                        <input type="radio" name="role" value={r.value} checked={f.role === r.value} onChange={() => set('role', r.value)} className="sr-only" />
                        <span className="flex items-center gap-2 text-sm font-bold text-ink"><r.icon className="h-4 w-4 text-accent" />{r.title}</span>
                        <span className="text-xs text-muted">{r.text}</span>
                      </label>
                    ))}
                  </div>
                  {fe('role') && <p role="alert" className="mt-1.5 text-xs font-medium text-live">{fe('role')}</p>}
                  <p className="mt-2 flex items-start gap-2 rounded-lg bg-slate-100 p-2.5 text-xs text-muted"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />Want to run tournaments? Sign up as a participant, then request organizer access from your profile. An administrator approves it.</p>
                </fieldset>
                <Field label="Full name" error={fe('name')}>{id => <Input id={id} autoComplete="name" value={f.name} onChange={e => set('name', e.target.value)} error={fe('name')} />}</Field>
              </>
            )}
            <Field label="Email" error={fe('email')}>{id => <Input id={id} type="email" autoComplete="email" value={f.email} onChange={e => set('email', e.target.value)} error={fe('email')} />}</Field>
            <Field label="Password" error={fe('password')} hint={mode === 'register' ? 'At least 8 characters' : undefined}>
              {id => <Input id={id} type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={f.password} onChange={e => set('password', e.target.value)} error={fe('password')} />}
            </Field>
            {mode === 'login' && <div className="-mt-2 text-right"><Link to="/forgot-password" className="text-xs font-semibold text-accent hover:underline">Forgot your password?</Link></div>}
            {err.message && !Object.keys(err.fields).length && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-live">{err.message}</p>}
            <Button type="submit" size="lg" className="w-full" loading={busy}>{mode === 'login' ? 'Sign in' : 'Create account'}</Button>
          </form>
          <p className="mt-6 text-center text-sm text-muted">Just want to watch? <Link to="/explore" className="font-semibold text-accent hover:underline">Browse public tournaments</Link></p>
        </div>
      </main>
    </div>
  );
}
