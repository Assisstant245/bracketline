import { useState } from 'react';
import { Plus, Star, Trash2 } from 'lucide-react';
import { Button, Field, Input, Textarea, cx } from './ui';
import ImageUpload from './ImageUpload';

/**
 * Team (or individual player) editor: name, logo, description and a roster with a captain.
 * onSubmit({ name, logoUrl, description, players }) may throw ApiError; its field messages are shown here.
 */
export default function TeamForm({ initial, individual, withPlayers = true, submitLabel = 'Save', onSubmit, onCancel }) {
  const [name, setName] = useState(initial?.name || '');
  const [logoUrl, setLogoUrl] = useState(initial?.logoUrl || null);
  const [description, setDescription] = useState(initial?.description || '');
  const [players, setPlayers] = useState(initial?.players?.length ? initial.players.map(p => ({ ...p })) : []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState({ fields: {}, message: '' });

  const set = (i, k, v) => setPlayers(ps => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  const captain = i => setPlayers(ps => ps.map((p, j) => ({ ...p, isCaptain: j === i ? !p.isCaptain : false })));
  const submit = async e => {
    e.preventDefault();
    setBusy(true); setErr({ fields: {}, message: '' });
    try {
      await onSubmit({
        name: name.trim(), logoUrl, description: description.trim(),
        ...(withPlayers && !individual ? {
          players: players.filter(p => p.name?.trim()).map(p => ({
            name: p.name.trim(), role: p.role?.trim() || null, inGameName: p.inGameName?.trim() || null, isCaptain: !!p.isCaptain,
            jerseyNumber: p.jerseyNumber === '' || p.jerseyNumber == null ? null : Number(p.jerseyNumber),
          })),
        } : {}),
      });
    } catch (x) { setErr({ fields: x.fields || {}, message: x.message }); } finally { setBusy(false); }
  };
  const fe = k => err.fields[k];

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label={individual ? 'Player name' : 'Team name'} error={fe('name') || fe('team.name')} required>
        {id => <Input id={id} value={name} maxLength={60} autoFocus placeholder={individual ? 'e.g. Ayesha Khan' : 'e.g. Night Owls'} onChange={e => setName(e.target.value)} error={fe('name')} />}
      </Field>
      {!individual && (
        <Field label="Description (optional)" error={fe('description')} hint="A line about the team: department, school, club.">
          {id => <Textarea id={id} value={description} maxLength={500} rows={2} onChange={e => setDescription(e.target.value)} />}
        </Field>
      )}
      {!individual && <ImageUpload label="Team logo (optional)" value={logoUrl} onChange={setLogoUrl} name={name} />}

      {withPlayers && !individual && (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-ink">Players <span className="font-normal text-muted">({players.length})</span></p>
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => setPlayers(ps => [...ps, { name: '', role: '', jerseyNumber: '', isCaptain: ps.length === 0 }])}>Add player</Button>
          </div>
          {players.length === 0 && <p className="rounded-lg bg-slate-50 p-3 text-sm text-muted">No players yet. You can add them now or later.</p>}
          <div className="space-y-2">
            {players.map((p, i) => (
              <div key={i} className="grid grid-cols-[auto_1fr_auto] items-center gap-2 rounded-xl border border-line p-2.5 sm:grid-cols-[auto_1.4fr_1fr_5rem_auto]">
                <button type="button" onClick={() => captain(i)} aria-label={p.isCaptain ? 'Captain' : 'Make captain'} aria-pressed={!!p.isCaptain} title={p.isCaptain ? 'Team captain' : 'Make captain'}
                  className={cx('rounded-lg p-2 transition', p.isCaptain ? 'bg-amber-100 text-amber-600' : 'text-slate-300 hover:bg-slate-100 hover:text-amber-500')}><Star className={cx('h-4 w-4', p.isCaptain && 'fill-current')} /></button>
                <Input aria-label="Player name" placeholder="Player name" value={p.name} maxLength={60} onChange={e => set(i, 'name', e.target.value)} />
                <Button variant="ghost" size="sm" aria-label="Remove player" className="sm:order-last" onClick={() => setPlayers(ps => ps.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                <Input aria-label="Role" placeholder="Role / position" value={p.role || ''} maxLength={40} onChange={e => set(i, 'role', e.target.value)} className="col-span-2 sm:col-span-1" />
                <Input aria-label="Jersey number" type="number" min="0" max="999" placeholder="#" value={p.jerseyNumber ?? ''} onChange={e => set(i, 'jerseyNumber', e.target.value)} className="col-span-1" />
              </div>
            ))}
          </div>
          {players.length > 0 && <p className="mt-2 text-xs text-muted">The star marks the team captain.</p>}
        </div>
      )}

      {err.message && !Object.keys(err.fields).length && <p role="alert" className="text-sm font-medium text-live">{err.message}</p>}
      <div className="flex justify-end gap-2 pt-1">
        {onCancel && <Button variant="secondary" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" loading={busy}>{submitLabel}</Button>
      </div>
    </form>
  );
}
