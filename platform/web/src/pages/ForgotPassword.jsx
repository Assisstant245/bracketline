import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { api } from '../lib/api';
import { useDocumentTitle } from '../lib/hooks';
import { Button, Field, Input } from '../components/ui';
import { Logo } from '../components/Layout';

export default function ForgotPassword() {
  useDocumentTitle('Forgot password');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');

  const submit = async e => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await api('/auth/forgot', { method: 'POST', body: { email }, auth: false }); setSent(true); }
    catch (x) { setErr(x.fields?.email || x.message); } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/explore" className="mb-8 inline-block"><Logo light={false} /></Link>
        {sent ? (
          <div className="rounded-2xl border border-line bg-white p-6 text-center shadow-card">
            <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600"><MailCheck className="h-7 w-7" /></span>
            <h1 className="text-xl font-extrabold text-ink">Check your inbox</h1>
            <p className="mt-2 text-sm text-muted">If an account exists for <b className="text-ink">{email}</b>, we sent a link to choose a new password. It works for one hour.</p>
            <p className="mt-3 text-xs text-muted">Running this locally without e-mail set up? The link is printed in the server window, or an administrator can create one for you.</p>
            <Button as={Link} to="/login" variant="secondary" className="mt-5 w-full">Back to sign in</Button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="rounded-2xl border border-line bg-white p-6 shadow-card">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">Forgot your password?</h1>
            <p className="mt-1 text-sm text-muted">Enter your email and we will send you a reset link.</p>
            <Field label="Email" className="mt-5" error={err}>{id => <Input id={id} type="email" autoComplete="email" autoFocus value={email} onChange={e => { setEmail(e.target.value); setErr(''); }} error={err} />}</Field>
            <Button type="submit" size="lg" className="mt-5 w-full" loading={busy} disabled={!email.trim()}>Send reset link</Button>
            <Link to="/login" className="mt-4 flex items-center justify-center gap-1 text-sm font-semibold text-accent hover:underline"><ArrowLeft className="h-4 w-4" />Back to sign in</Link>
          </form>
        )}
      </div>
    </div>
  );
}
