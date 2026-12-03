import { useState } from 'react';
import { Building2, CalendarClock, ClipboardList, Mail, ShieldCheck, Trophy, UserRound, Users, Zap } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAsync, useDocumentTitle } from '../lib/hooks';
import { useToast } from '../lib/toast';
import { fmtDate } from '../lib/format';
import { Avatar, Badge, Button, CountUp, Field, Input, Textarea, cx } from '../components/ui';
import { Hero } from '../components/MatchDay';

function Panel({ icon: Icon, title, subtitle, children, className }) {
  return (
    <section className={cx('animate-fade-up rounded-3xl border border-line bg-white p-6', className)}>
      <h2 className="font-display flex items-center gap-3 text-2xl text-ink"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 text-accent"><Icon className="h-5 w-5" /></span>{title}</h2>
      {subtitle && <p className="mt-1.5 text-base text-muted">{subtitle}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** Nobody can make themselves an organizer: a participant asks, an admin decides. */
function OrganizerAccess({ user }) {
  const toast = useToast();
  const { data, reload } = useAsync(() => api('/auth/organizer-request'), []);
  const [f, setF] = useState({ organization: user.organization || '', message: '' });
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const req = data?.request;
  if (user.role !== 'participant') return null;
  const send = async e => {
    e.preventDefault(); setBusy(true); setErr({});
    try { await api('/auth/organizer-request', { method: 'POST', body: f }); toast('Request sent. An administrator will review it.'); reload({ silent: true }); }
    catch (x) { setErr(x.fields || { _: x.message }); } finally { setBusy(false); }
  };
  return (
    <Panel icon={Building2} title="Organizer access" subtitle="Organizers create tournaments and approve team registrations.">
      {req?.status === 'pending' ? (
        <p className="flex flex-wrap items-center gap-2 text-base text-ink"><Badge tone="amber">Pending</Badge>Your request for <b>{req.organization}</b> is waiting for an administrator.</p>
      ) : (
        <form onSubmit={send} noValidate className="space-y-4">
          {req?.status === 'rejected' && <p role="status" className="rounded-xl bg-red-50 p-3 text-base text-red-300">Your last request was declined{req.reason ? `: ${req.reason}` : '.'} You can send a new one.</p>}
          <Field label="School, club or organization" required error={err.organization}>{i => <Input id={i} value={f.organization} maxLength={100} onChange={e => setF(x => ({ ...x, organization: e.target.value }))} error={err.organization} />}</Field>
          <Field label="Why do you need it? (optional)">{i => <Textarea id={i} rows={2} maxLength={500} value={f.message} onChange={e => setF(x => ({ ...x, message: e.target.value }))} />}</Field>
          {err._ && <p role="alert" className="text-base font-medium text-live">{err._}</p>}
          <Button type="submit" size="lg" loading={busy} icon={Building2}>Request organizer access</Button>
        </form>
      )}
    </Panel>
  );
}

const ROLE_TONE = { admin: 'red', organizer: 'blue', scorekeeper: 'amber', participant: 'green' };

function Stat({ icon: Icon, label, value }) {
  return (
    <div className="animate-fade-up rounded-3xl bg-black/25 p-4 text-white ring-1 ring-white/10 backdrop-blur-sm">
      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15"><Icon className="h-5 w-5" /></span>
      <p className="font-display mt-3 text-4xl leading-none"><CountUp value={value} /></p>
      <p className="mt-1.5 text-xs font-semibold uppercase tracking-wider text-white/70">{label}</p>
    </div>
  );
}

export default function Profile() {
  useDocumentTitle('Profile');
  const { user, setUser, isOrganizer, isScorekeeper } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ name: user.name, email: user.email, organization: user.organization || '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState({});
  const summary = useAsync(() => api('/dashboard'), []);
  const d = summary.data;

  const save = async e => {
    e.preventDefault();
    setBusy(true); setErr({});
    try { const r = await api('/auth/me', { method: 'PUT', body: { name: f.name, email: f.email, organization: f.organization.trim() || null } }); setUser(r.user); toast('Profile saved'); }
    catch (x) { setErr(x.fields?.name || x.fields?.email ? x.fields : { _: x.message }); } finally { setBusy(false); }
  };
  const changed = f.name.trim() !== user.name || f.email.trim().toLowerCase() !== user.email || (f.organization.trim() || '') !== (user.organization || '');

  const stats = !d ? [] : isScorekeeper
    ? [[Zap, 'Matches assigned', d.totals.assigned], [Trophy, 'Completed', d.totals.completed]]
    : isOrganizer
      ? [[Trophy, 'Tournaments created', d.totals.tournaments], [Users, 'Teams approved', d.totals.teams]]
      : [[ClipboardList, 'Registrations', d.registrations.length], [CalendarClock, 'Upcoming matches', d.upcomingMatches.length]];

  return (
    <>
      <Hero eyebrow="Your account" title="Profile">
        <div className="mt-6 flex flex-wrap items-center gap-5">
          <Avatar name={user.name} src={user.avatarUrl} size="xl" className="!h-24 !w-24 !rounded-full text-3xl ring-4 ring-white/30" />
          <div className="min-w-0">
            <p className="font-display truncate text-4xl leading-none">{user.name}</p>
            <p className="mt-2 flex items-center gap-2 text-lg text-white/85"><Mail className="h-4 w-4 shrink-0" /><span className="truncate">{user.email}</span></p>
            {user.organization && <p className="mt-1 flex items-center gap-2 text-base text-white/70"><Building2 className="h-4 w-4 shrink-0" />{user.organization}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Badge tone={ROLE_TONE[user.role] || 'slate'} className="!px-3 !py-1 !text-sm capitalize"><ShieldCheck className="h-4 w-4" />{user.role}</Badge>
              <span className="text-sm text-white/70">Member since {fmtDate(user.createdAt)}</span>
            </div>
          </div>
        </div>
        {stats.length > 0 && <div className="mt-6 grid max-w-lg grid-cols-2 gap-3">{stats.map(([I, l, v]) => <Stat key={l} icon={I} label={l} value={v} />)}</div>}
      </Hero>

      <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-2">
        <Panel icon={UserRound} title="Personal information" className="lg:col-span-2">
          <form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" error={err.name}>{i => <Input id={i} value={f.name} maxLength={60} onChange={e => setF(x => ({ ...x, name: e.target.value }))} error={err.name} />}</Field>
            <Field label="Email" error={err.email}>{i => <Input id={i} type="email" value={f.email} onChange={e => setF(x => ({ ...x, email: e.target.value }))} error={err.email} />}</Field>
            <Field label="Organization / school / club" hint="Optional" className="sm:col-span-2">{i => <Input id={i} value={f.organization} maxLength={100} onChange={e => setF(x => ({ ...x, organization: e.target.value }))} />}</Field>
            {err._ && <p role="alert" className="text-base font-medium text-live sm:col-span-2">{err._}</p>}
            <div className="flex justify-end sm:col-span-2"><Button type="submit" size="lg" loading={busy} disabled={!changed}>Save changes</Button></div>
          </form>
        </Panel>
        <div className="lg:col-span-2"><OrganizerAccess user={user} /></div>
      </div>
    </>
  );
}
