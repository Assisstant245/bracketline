import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { api } from '../lib/api';
import { useDocumentTitle } from '../lib/hooks';
import { Button, Field, Input } from '../components/ui';
import { Logo } from '../components/Layout';

export default function ResetPassword() {
  useDocumentTitle('Choose a new password');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const nav = useNavigate();
  const [pw, setPw] = useState({ password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState({});
  const [done, setDone] = useState(false);

  const submit = async e => {
    e.preventDefault();
    if (pw.password !== pw.confirm) return setErr({ confirm: 'The passwords do not match' });
    setBusy(true); setErr({});
    try { await api('/auth/reset', { method: 'POST', body: { token, password: pw.password }, auth: false }); setDone(true); setTimeout(() => nav('/login'), 2500); }
    catch (x) { setErr(x.fields?.password ? { password: x.fields.password } : { _: x.message }); } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/explore" className="mb-8 inline-block"><Logo light={false} /></Link>
        {done ? (
          <div className="rounded-2xl border border-line bg-white p-6 text-center shadow-card">
            <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600"><CheckCircle2 className="h-7 w-7" /></span>
            <h1 className="text-xl font-extrabold text-ink">Password updated</h1>
            <p className="mt-2 text-sm text-muted">You can sign in with your new password. Taking you there…</p>
            <Button as={Link} to="/login" className="mt-5 w-full">Sign in now</Button>
          </div>
        ) : !token ? (
          <div className="rounded-2xl border border-line bg-white p-6 text-center shadow-card">
            <h1 className="text-xl font-extrabold text-ink">This link is incomplete</h1>
            <p className="mt-2 text-sm text-muted">Open the link from your email again, or request a new one.</p>
            <Button as={Link} to="/forgot-password" className="mt-5 w-full">Request a new link</Button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-4 rounded-2xl border border-line bg-white p-6 shadow-card">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-100 text-accent"><KeyRound className="h-6 w-6" /></span>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">Choose a new password</h1>
            <Field label="New password" error={err.password} hint="At least 8 characters">{id => <Input id={id} type="password" autoComplete="new-password" autoFocus value={pw.password} onChange={e => setPw(x => ({ ...x, password: e.target.value }))} error={err.password} />}</Field>
            <Field label="Confirm new password" error={err.confirm}>{id => <Input id={id} type="password" autoComplete="new-password" value={pw.confirm} onChange={e => setPw(x => ({ ...x, confirm: e.target.value }))} error={err.confirm} />}</Field>
            {err._ && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-live">{err._} <Link to="/forgot-password" className="underline">Request a new link</Link></p>}
            <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!pw.password}>Update password</Button>
          </form>
        )}
      </div>
    </div>
  );
}
