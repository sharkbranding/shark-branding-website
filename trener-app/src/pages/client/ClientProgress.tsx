import { useAuth } from '../../lib/auth';
import { ProgressView } from '../../components/ProgressView';

export default function ClientProgress() {
  const { client } = useAuth();
  return (
    <div className="stack">
      <h2>Môj pokrok</h2>
      <ProgressView clientId={client!.id} showCheckins={client!.mod_checkins} showTraining={client!.mod_training && client!.mod_progress} />
    </div>
  );
}
