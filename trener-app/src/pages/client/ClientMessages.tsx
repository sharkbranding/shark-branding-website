import { useAuth } from '../../lib/auth';
import { Chat } from '../../components/Chat';
import { Empty } from '../../components/ui';

export default function ClientMessages() {
  const { client } = useAuth();
  if (!client!.mod_messages) return <Empty>Správy nie sú sprístupnené.</Empty>;
  return (
    <div className="stack">
      <h2>Správy s trénerom</h2>
      <Chat clientId={client!.id} trainerId={client!.trainer_id} clientName={client!.full_name} />
    </div>
  );
}
