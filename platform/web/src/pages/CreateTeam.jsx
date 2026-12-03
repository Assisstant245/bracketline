import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { api } from '../lib/api';
import { useDocumentTitle } from '../lib/hooks';
import { useToast } from '../lib/toast';
import { Card, PageHeader } from '../components/ui';
import TeamForm from '../components/TeamForm';

/** Create a team: name, logo, description, players and the captain. */
export default function CreateTeam() {
  useDocumentTitle('Create team');
  const nav = useNavigate();
  const toast = useToast();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Create a team" subtitle="Add your players now or later. Then register the team in a tournament."
        back={<Link to="/teams" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline"><ArrowLeft className="h-4 w-4" />My teams</Link>} />
      <Card className="p-5 sm:p-6">
        <TeamForm submitLabel="Create team" onCancel={() => nav('/teams')}
          onSubmit={async data => { const r = await api('/teams', { method: 'POST', body: data }); toast('Team created'); nav(`/teams/${r.team.id}`); }} />
      </Card>
    </div>
  );
}
