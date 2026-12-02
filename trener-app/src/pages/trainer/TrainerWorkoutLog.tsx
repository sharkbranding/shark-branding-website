import { useParams } from 'react-router-dom';
import { fetchClient, fetchWorkout } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { ErrorBox, Spinner } from '../../components/ui';
import { WorkoutLogger } from '../client/ClientWorkout';

/** Tréner zapíše výsledky tréningu za klienta (napr. priamo na osobnom tréningu). */
export default function TrainerWorkoutLog() {
  const { workoutId } = useParams();
  const { data, error } = useLoad(async () => {
    const w = await fetchWorkout(workoutId!);
    return { planId: w.plan_id, client: await fetchClient(w.plan.client_id!) };
  }, [workoutId]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  return (
    <div style={{ maxWidth: 640 }}>
      <div className="info-box" style={{ marginBottom: 12 }}>Zapisuješ tréning za klienta <b>&nbsp;{data.client.full_name}</b>.</div>
      <WorkoutLogger workoutId={workoutId!} client={data.client} backTo={`/t/plan/${data.planId}?w=${workoutId}`} byTrainer />
    </div>
  );
}
