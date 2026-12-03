import { useState } from 'react';
import { Check, KeyRound, Search, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync, useDebounced, useDocumentTitle } from '../lib/hooks';
import { useToast } from '../lib/toast';
import { timeAgo } from '../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Input, Modal, PageHeader, PageLoader, Select, Textarea } from '../components/ui';

const ROLES = ['participant', 'scorekeeper', 'organizer', 'admin'];

function RejectDialog({ req, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { await api(`/admin/organizer-requests/${req.id}/reject`, { method: 'POST', body: { reason } }); onDone('Request rejected'); } catch (e) { setErr(e.fields?.reason || e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Reject ${req.userName}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="danger" loading={busy} onClick={go}>Reject request</Button></>}>
      <Field label="Reason (shown to the user)" error={err} required>{i => <Textarea id={i} rows={3} autoFocus value={reason} onChange={e => setReason(e.target.value)} error={err} maxLength={300} />}</Field>
    </Modal>
  );
}

/** Administrator: organizer access requests and user management. */
export default function Admin() {
  useDocumentTitle('Admin');
  const toast = useToast();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [query, setQuery] = useState({ q: '', role: '' });
  const reqs = useAsync(() => api('/admin/organizer-requests'), []);
  const users = useAsync(() => api(`/admin/users?q=${encodeURIComponent(query.q)}&role=${query.role}`), [query.q, query.role]);
  const [rejecting, setRejecting] = useState(null);
  const [link, setLink] = useState(null);
  const debounced = useDebounced(v => setQuery(x => ({ ...x, q: v })), 350);

  const approve = async r => {
    try { await api(`/admin/organizer-requests/${r.id}/approve`, { method: 'POST', body: {} }); toast(`${r.userName} is now an organizer`); reqs.reload({ silent: true }); users.reload({ silent: true }); } catch (e) { toast.error(e.message); }
  };
  const changeRole = async (u, next) => {
    try { await api(`/admin/users/${u.id}/role`, { method: 'PUT', body: { role: next } }); toast(`${u.name} is now ${next}`); users.reload({ silent: true }); } catch (e) { toast.error(e.message); users.reload({ silent: true }); }
  };
  const resetLink = async u => {
    try { const r = await api(`/admin/users/${u.id}/reset-link`, { method: 'POST', body: {} }); setLink({ ...r, name: u.name }); } catch (e) { toast.error(e.message); }
  };

  if (reqs.loading && !reqs.data) return <PageLoader />;
  if (reqs.error) return <ErrorState error={reqs.error} retry={reqs.reload} />;
  const pending = reqs.data.requests.filter(r => r.status === 'pending');
  const done = reqs.data.requests.filter(r => r.status !== 'pending').slice(0, 8);

  return (
    <>
      <PageHeader title="Admin" subtitle="Approve organizers and manage accounts." />
      <Card className="mb-6">
        <CardHeader title={`Organizer requests (${pending.length} pending)`} subtitle="Nobody can make themselves an organizer. They ask, you decide." />
        {pending.length === 0 ? <p className="px-5 py-6 text-sm text-muted">No pending requests.</p> : (
          <ul className="divide-y divide-line">
            {pending.map(r => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <div className="min-w-0 flex-1"><p className="text-sm font-bold text-ink">{r.userName} <span className="font-normal text-muted">· {r.userEmail}</span></p>
                  <p className="text-sm text-slate-700">{r.organization}</p>{r.message && <p className="mt-0.5 text-sm text-muted">“{r.message}”</p>}<p className="mt-0.5 text-xs text-muted">{timeAgo(r.createdAt)}</p></div>
                <Button size="sm" variant="success" icon={Check} onClick={() => approve(r)}>Approve</Button>
                <Button size="sm" variant="secondary" icon={X} onClick={() => setRejecting(r)}>Reject</Button>
              </li>
            ))}
          </ul>
        )}
        {done.length > 0 && <p className="border-t border-line px-5 py-3 text-xs text-muted">Recently reviewed: {done.map(r => `${r.userName} (${r.status})`).join(', ')}</p>}
      </Card>

      <Card>
        <CardHeader title="Users" action={<div className="flex gap-2">
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input aria-label="Search users" placeholder="Name or email" value={q} onChange={e => { setQ(e.target.value); debounced(e.target.value); }} className="!pl-9" /></div>
          <Select aria-label="Filter by role" value={role} onChange={e => { setRole(e.target.value); setQuery(x => ({ ...x, role: e.target.value })); }}><option value="">All roles</option>{ROLES.map(x => <option key={x} value={x}>{x}</option>)}</Select>
        </div>} />
        {!users.data ? <PageLoader /> : users.data.users.length === 0 ? <EmptyState title="No users found" /> : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-muted"><tr><th className="px-5 py-3 text-left">User</th><th className="px-3 py-3 text-left">Role</th><th className="px-3 py-3 text-left">Joined</th><th className="px-5 py-3" /></tr></thead>
              <tbody className="divide-y divide-line">
                {users.data.users.map(u => (
                  <tr key={u.id}>
                    <td className="px-5 py-3"><p className="font-semibold text-ink">{u.name}</p><p className="text-xs text-muted">{u.email}{u.organization ? ` · ${u.organization}` : ''}</p></td>
                    <td className="px-3 py-3"><Select aria-label={`Role of ${u.name}`} value={u.role} onChange={e => changeRole(u, e.target.value)} className="!w-36 !py-1.5">{ROLES.map(x => <option key={x} value={x}>{x}</option>)}</Select></td>
                    <td className="px-3 py-3 text-muted">{timeAgo(u.createdAt)}</td>
                    <td className="px-5 py-3 text-right"><Button size="sm" variant="ghost" icon={KeyRound} onClick={() => resetLink(u)}>Reset link</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {rejecting && <RejectDialog req={rejecting} onClose={() => setRejecting(null)} onDone={m => { toast(m); setRejecting(null); reqs.reload({ silent: true }); }} />}
      <Modal open={!!link} onClose={() => setLink(null)} title="Password reset link" footer={<Button onClick={() => setLink(null)}>Done</Button>}>
        {link && <><p className="text-sm text-muted">Send this link to <b className="text-ink">{link.name}</b> ({link.email}). It works once and expires in {link.expiresInMinutes} minutes.</p>
          <input readOnly aria-label="Reset link" value={link.link} onFocus={e => e.target.select()} className="mt-3 w-full rounded-lg border border-line bg-slate-50 px-3 py-2 text-xs" />
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => { navigator.clipboard?.writeText(link.link); toast('Link copied'); }}>Copy link</Button></>}
      </Modal>
    </>
  );
}
