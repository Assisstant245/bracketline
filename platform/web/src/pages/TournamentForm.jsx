import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, GitBranch, GitMerge, Info, Shield, UserPlus, Users } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAsync, useDocumentTitle } from '../lib/hooks';
import { useToast } from '../lib/toast';
import { SPORTS, fromLocalInput, toLocalInput } from '../lib/format';
import { Button, Card, ErrorState, Field, Input, PageHeader, PageLoader, Select, Textarea, Toggle, cx } from '../components/ui';
import ImageUpload from '../components/ImageUpload';

const blank = {
  name: '', description: '', sport: 'football', customGame: '', organizationName: '', venue: '', rules: '', logoUrl: null, bannerUrl: null,
  format: 'single', grandFinalReset: false, participantType: 'team', startDate: '', endDate: '', registrationDeadline: '', status: 'draft',
  maxParticipants: 16, minPlayers: 0, maxPlayers: 30, registrationType: 'both', allowMultiTeamPlayers: false, scoringLabel: '', isPublic: true,
};

const FORMATS = [
  { value: 'single', icon: GitMerge, title: 'Single elimination', text: 'One loss and a team is out. Fast and simple. Needs at least 2 participants.' },
  { value: 'double', icon: GitBranch, title: 'Double elimination', text: 'A second chance in the losers bracket, then a grand final. Needs at least 3 participants.' },
];
const REG_TYPES = [
  { value: 'both', icon: Users, title: 'Organizer and participants', text: 'You can add teams yourself and participants can apply for approval.' },
  { value: 'participant', icon: UserPlus, title: 'Participant self-registration', text: 'Teams apply and you approve or reject them.' },
  { value: 'organizer', icon: Shield, title: 'Organizer only', text: 'Only you add teams. Participants cannot apply.' },
];
const STATUS_HELP = {
  draft: 'Only you can see it. Publish when it is ready.',
  registration_open: 'Visible to everyone. Participants can apply.',
  registration_closed: 'Visible, but no new applications.',
  upcoming: 'Visible, registration finished, waiting for the start.',
  cancelled: 'The tournament will not take place. Registered teams are notified.',
};

function Section({ title, subtitle, children }) {
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-base font-bold text-ink">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      <div className="mt-5 space-y-5">{children}</div>
    </Card>
  );
}

function Choice({ checked, disabled, onSelect, icon: Icon, title, text }) {
  return (
    <label className={cx('flex gap-3 rounded-xl border-2 p-4 transition', disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer', checked ? 'border-accent bg-accent-100/50' : 'border-line hover:border-slate-300')}>
      <input type="radio" className="sr-only" disabled={disabled} checked={checked} onChange={onSelect} />
      <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', checked ? 'bg-accent text-white' : 'bg-slate-100 text-slate-500')}><Icon className="h-5 w-5" /></span>
      <span><span className="block text-sm font-bold text-ink">{title}</span><span className="mt-0.5 block text-xs text-muted">{text}</span></span>
    </label>
  );
}

export default function TournamentForm() {
  const { id } = useParams();
  const editing = !!id;
  useDocumentTitle(editing ? 'Edit tournament' : 'Create tournament');
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const [f, setF] = useState({ ...blank, organizationName: user?.organization || '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState({ fields: {}, message: '' });
  const existing = useAsync(() => (editing ? api(`/tournaments/${id}`) : Promise.resolve(null)), [id]);
  const t = existing.data?.tournament;

  useEffect(() => {
    if (!t) return;
    setF({
      name: t.name, description: t.description || '', sport: t.sport, customGame: t.customGame || '', organizationName: t.organizationName || '', venue: t.venue || '', rules: t.rules || '',
      logoUrl: t.logoUrl, bannerUrl: t.bannerUrl, format: t.format, grandFinalReset: t.grandFinalReset, participantType: t.participantType, startDate: t.startDate || '', endDate: t.endDate || '',
      registrationDeadline: toLocalInput(t.registrationDeadline), status: t.status, maxParticipants: t.maxParticipants, minPlayers: t.minPlayers, maxPlayers: t.maxPlayers,
      registrationType: t.registrationType, allowMultiTeamPlayers: t.allowMultiTeamPlayers, scoringLabel: t.scoringLabel || '', isPublic: t.isPublic,
    });
  }, [t]);

  if (editing && existing.loading) return <PageLoader />;
  if (existing.error) return <ErrorState error={existing.error} retry={existing.reload} />;
  if (editing && t && !t.canManage) return <ErrorState error={{ message: 'Only the organizer can edit this tournament.' }} />;

  const locked = !!t?.hasBracket;                      // the format is fixed once a bracket exists
  const individual = f.participantType === 'individual';
  // typing in a field clears its error straight away
  const set = (k, v) => { setF(x => ({ ...x, [k]: v })); setErr(e => (e.fields[k] ? { ...e, fields: { ...e.fields, [k]: undefined } } : e)); };
  const fe = k => err.fields[k];
  const num = v => (v === '' ? '' : Number(v));

  const submit = async e => {
    e.preventDefault();
    setBusy(true); setErr({ fields: {}, message: '' });
    const body = {
      name: f.name.trim(), description: f.description.trim(), sport: f.sport, customGame: f.sport === 'custom' ? f.customGame.trim() : null,
      organizationName: f.organizationName.trim() || null, venue: f.venue.trim() || null, rules: f.rules.trim(),
      logoUrl: f.logoUrl, bannerUrl: f.bannerUrl, format: f.format, grandFinalReset: f.format === 'double' && f.grandFinalReset,
      participantType: f.participantType, startDate: f.startDate || null, endDate: f.endDate || null,
      registrationDeadline: fromLocalInput(f.registrationDeadline), status: f.status, maxParticipants: Number(f.maxParticipants),
      minPlayers: individual ? 1 : Number(f.minPlayers || 0), maxPlayers: individual ? 1 : Number(f.maxPlayers || 30),
      registrationType: f.registrationType, allowMultiTeamPlayers: f.allowMultiTeamPlayers, scoringLabel: f.scoringLabel.trim() || null, isPublic: f.isPublic,
    };
    try {
      const r = await api(editing ? `/tournaments/${id}` : '/tournaments', { method: editing ? 'PUT' : 'POST', body });
      toast(editing ? 'Tournament updated' : f.status === 'draft' ? 'Draft saved. Publish it when you are ready.' : 'Tournament created');
      nav(`/tournaments/${r.tournament.id}`);
    } catch (x) { setErr({ fields: x.fields || {}, message: x.message }); window.scrollTo({ top: 0, behavior: 'smooth' }); } finally { setBusy(false); }
  };

  const statuses = locked ? null : ['draft', 'registration_open', 'registration_closed', 'upcoming', 'cancelled'];
  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-3xl space-y-6">
      {!editing && <PageHeader title="Create tournament" subtitle="Set up the basics. You can add teams and generate the bracket next."
        back={<Link to="/tournaments" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline"><ArrowLeft className="h-4 w-4" />All tournaments</Link>} />}
      {err.message && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-live">{err.message}</div>}

      <Section title="Basic information">
        <Field label="Tournament name" required error={fe('name')}>{i => <Input id={i} value={f.name} maxLength={100} placeholder="College Cricket Championship 2026" onChange={e => set('name', e.target.value)} error={fe('name')} />}</Field>
        <Field label="Description" error={fe('description')} hint="Shown on the public page.">{i => <Textarea id={i} value={f.description} maxLength={2000} rows={3} onChange={e => set('description', e.target.value)} />}</Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Sport or game" required error={fe('sport')}>
            {i => <Select id={i} value={f.sport} onChange={e => set('sport', e.target.value)}>{SPORTS.map(s => <option key={s.value} value={s.value}>{s.emoji} {s.label}</option>)}</Select>}
          </Field>
          {f.sport === 'custom' && <Field label="Game name" required error={fe('customGame')}>{i => <Input id={i} value={f.customGame} maxLength={60} placeholder="e.g. Rocket League" onChange={e => set('customGame', e.target.value)} error={fe('customGame')} />}</Field>}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Organization" hint="School, college, university or club" error={fe('organizationName')}>{i => <Input id={i} value={f.organizationName} maxLength={100} placeholder="Government College University" onChange={e => set('organizationName', e.target.value)} />}</Field>
          <Field label="Venue / location" error={fe('venue')}>{i => <Input id={i} value={f.venue} maxLength={150} placeholder="GCU Cricket Ground" onChange={e => set('venue', e.target.value)} />}</Field>
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <ImageUpload label="Banner" shape="banner" value={f.bannerUrl} onChange={v => set('bannerUrl', v)} />
          <ImageUpload label="Logo" shape="logo" name={f.name} value={f.logoUrl} onChange={v => set('logoUrl', v)} />
        </div>
      </Section>

      <Section title="Match rules" subtitle="Players and visitors read these before registering.">
        <Field label="Rules" error={fe('rules')}>{i => <Textarea id={i} value={f.rules} maxLength={4000} rows={4} placeholder={'T20 format, 20 overs a side.\nTeams of 11 plus 4 reserves.\nCaptains report 30 minutes before the toss.'} onChange={e => set('rules', e.target.value)} />}</Field>
        {(f.sport === 'custom' || ['pubg', 'valorant', 'cs2', 'dota2'].includes(f.sport)) && (
          <Field label="Score is counted in" hint="Shown on scoreboards, for example Rounds, Kills or Maps." error={fe('scoringLabel')}>
            {i => <Input id={i} value={f.scoringLabel} maxLength={30} placeholder="Rounds" onChange={e => set('scoringLabel', e.target.value)} />}
          </Field>
        )}
      </Section>

      <Section title="Dates & status">
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Start date" error={fe('startDate')}>{i => <Input id={i} type="date" value={f.startDate} onChange={e => set('startDate', e.target.value)} />}</Field>
          <Field label="End date" error={fe('endDate')}>{i => <Input id={i} type="date" value={f.endDate} min={f.startDate || undefined} onChange={e => set('endDate', e.target.value)} error={fe('endDate')} />}</Field>
          <Field label="Registration deadline" error={fe('registrationDeadline')}>{i => <Input id={i} type="datetime-local" value={f.registrationDeadline} onChange={e => set('registrationDeadline', e.target.value)} />}</Field>
        </div>
        <Field label="Status" error={fe('status')} hint={locked ? 'Once the bracket exists the status follows it (ongoing, then completed). You can still cancel the tournament.' : STATUS_HELP[f.status]}>
          {i => (
            <Select id={i} value={f.status} onChange={e => set('status', e.target.value)} disabled={locked && !['ongoing', 'cancelled'].includes(f.status) && f.status !== 'completed'}>
              {statuses ? statuses.map(s => <option key={s} value={s}>{{ draft: 'Draft', registration_open: 'Registration open', registration_closed: 'Registration closed', upcoming: 'Upcoming', cancelled: 'Cancelled' }[s]}</option>)
                : <><option value={f.status}>{{ ongoing: 'Ongoing', completed: 'Completed', cancelled: 'Cancelled' }[f.status] || f.status}</option>{f.status !== 'cancelled' && f.status !== 'completed' && <option value="cancelled">Cancelled</option>}</>}
            </Select>
          )}
        </Field>
      </Section>

      <Section title="Format" subtitle={locked ? 'The format cannot be changed after the bracket is generated. Reset the bracket first.' : 'How teams move through the tournament.'}>
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Tournament format">
          {FORMATS.map(o => <Choice key={o.value} {...o} disabled={locked} checked={f.format === o.value} onSelect={() => set('format', o.value)} />)}
        </div>
        {f.format === 'double' && (
          <Toggle checked={f.grandFinalReset} onChange={v => !locked && set('grandFinalReset', v)} label="Grand final reset"
            hint="If the losers-bracket finalist wins the first grand final, a second one is played to decide the champion." />
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Participants are" hint={locked ? 'Fixed once the bracket exists.' : undefined}>
            {i => <Select id={i} value={f.participantType} disabled={locked} onChange={e => set('participantType', e.target.value)}><option value="team">Teams</option><option value="individual">Individual players</option></Select>}
          </Field>
          <Field label={individual ? 'Maximum players' : 'Maximum teams'} required error={fe('maxParticipants')} hint="2 to 128">
            {i => <Input id={i} type="number" min={2} max={128} value={f.maxParticipants} onChange={e => set('maxParticipants', e.target.value)} error={fe('maxParticipants')} />}
          </Field>
        </div>
      </Section>

      <Section title="Registration" subtitle="Who can add teams, and what a team must look like.">
        <div className="grid gap-3" role="radiogroup" aria-label="Registration type">
          {REG_TYPES.map(o => <Choice key={o.value} {...o} checked={f.registrationType === o.value} onSelect={() => set('registrationType', o.value)} />)}
        </div>
        {!individual && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Minimum players per team" error={fe('minPlayers')}>{i => <Input id={i} type="number" min={0} max={100} value={f.minPlayers} onChange={e => set('minPlayers', num(e.target.value))} error={fe('minPlayers')} />}</Field>
            <Field label="Maximum players per team" error={fe('maxPlayers')}>{i => <Input id={i} type="number" min={1} max={100} value={f.maxPlayers} onChange={e => set('maxPlayers', num(e.target.value))} error={fe('maxPlayers')} />}</Field>
          </div>
        )}
        {!individual && <Toggle checked={f.allowMultiTeamPlayers} onChange={v => set('allowMultiTeamPlayers', v)} label="Allow a player in more than one team"
          hint="Off by default: the same person cannot be registered with two teams of this tournament." />}
      </Section>

      <Section title="Visibility">
        <Toggle checked={f.isPublic} onChange={v => set('isPublic', v)} label="Public tournament"
          hint="Anyone with the link can view the bracket, schedule and live scores without an account. Turn off to keep it private." />
        <p className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-muted"><Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" />Only you, administrators and the scorekeepers you assign can change scores, whatever the visibility.</p>
      </Section>

      <div className="flex flex-wrap justify-end gap-3 pb-4">
        <Button as={Link} to={editing ? `/tournaments/${id}` : '/tournaments'} variant="secondary">Cancel</Button>
        <Button type="submit" size="lg" loading={busy}>{editing ? 'Save changes' : f.status === 'draft' ? 'Save as draft' : 'Create tournament'}</Button>
      </div>
    </form>
  );
}
