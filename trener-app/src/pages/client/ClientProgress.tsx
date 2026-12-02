import { useAuth } from '../../lib/auth';
import { ProgressView } from '../../components/ProgressView';
import { InBodyCard } from '../../components/InBody';
import { CalorieBurnCard } from '../../components/CalorieBurn';
import { ProgressPhotos } from '../../components/ProgressPhotos';

export default function ClientProgress() {
  const { client } = useAuth();
  return (
    <div className="stack">
      <h2>Môj pokrok</h2>
      <ProgressPhotos client={client!} />
      <InBodyCard client={client!} readOnly />
      <CalorieBurnCard client={client!} />
      <ProgressView clientId={client!.id} showCheckins={client!.mod_checkins} showTraining={client!.mod_training && client!.mod_progress} />
    </div>
  );
}
