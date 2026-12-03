import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase, must, signedUrl } from '../../lib/supabase';
import { useLoad } from '../../lib/hooks';
import { fmtDate } from '../../lib/dates';
import { fetchClient } from '../../lib/api';
import { prescriptionText } from '../../lib/training';
import type { SetLog, WorkoutLog } from '../../lib/types';
import { Badge, Card, ErrorBox, PageHeader, Spinner } from '../../components/ui';
import { Comments } from '../../components/Comments';

/** Záznam odcvičeného tréningu: pôvodné zadanie (snímka) vedľa reálnych výsledkov. */
export default function WorkoutLogView() {
  const { id } = useParams();
  const { data, error } = useLoad(async () => {
    const log = must(await supabase.from('workout_logs').select('*, sets:set_logs(*)').eq('id', id!).single()) as WorkoutLog & { sets: SetLog[] };
    const client = await fetchClient(log.client_id);
    return { log, client };
  }, [id]);
  const [video, setVideo] = useState<string | null>(null);
  useEffect(() => { if (data?.log.video_path) signedUrl(data.log.video_path).then(setVideo); }, [data?.log.video_path]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const { log, client } = data;
  const presc = log.prescription?.exercises ?? [];
  const byWe = new Map<string, SetLog[]>();
  for (const s of log.sets) { const k = s.workout_exercise_id ?? s.exercise_id ?? ''; byWe.set(k, [...(byWe.get(k) ?? []), s].sort((a, b) => a.set_no - b.set_no)); }
  return (
    <div>
      <PageHeader back={`/t/klienti/${client.id}/treningy`} title={log.workout_name ?? 'Tréning'}
        subtitle={<span className="row"><Link to={`/t/klienti/${client.id}`}>{client.full_name}</Link> · {fmtDate(log.performed_on, true)}
          {log.completed ? <Badge tone="green">Splnený</Badge> : <Badge>Rozpracovaný</Badge>}{log.feeling && <Badge tone="blue">Pocit {log.feeling}/5</Badge>}</span>} />
      <div className="grid-2">
        <div className="stack">
          {presc.map((p) => {
            const sets = byWe.get(p.workout_exercise_id) ?? byWe.get(p.exercise_id) ?? [];
            return (
              <Card key={p.workout_exercise_id} title={p.name}>
                <div className="small muted">Zadanie: {prescriptionText(p)}</div>
                <table className="table" style={{ marginTop: 6 }}>
                  <thead><tr><th>Séria</th><th>Opakovania</th><th>Záťaž</th><th>Poznámka</th></tr></thead>
                  <tbody>
                    {sets.length === 0 && <tr><td colSpan={4} className="muted">Nezapísané</td></tr>}
                    {sets.map((s) => <tr key={s.id}><td>{s.set_no}</td><td>{s.reps ?? '–'}</td><td>{s.load_kg != null ? `${Number(s.load_kg)} kg` : '–'}</td><td>{s.note}</td></tr>)}
                  </tbody>
                </table>
                <Comments targetType="exercise" targetId={`${p.workout_exercise_id}`} clientId={client.id} trainerId={client.trainer_id} compact />
              </Card>
            );
          })}
        </div>
        <div className="stack">
          <Card title="Komentár klienta">{log.comment ? <p className="pre">{log.comment}</p> : <span className="muted">Bez komentára</span>}</Card>
          {log.video_path && <Card title="Video techniky">{video ? <video src={video} controls style={{ width: '100%', borderRadius: 8 }} /> : <Spinner />}</Card>}
          <Card title="Komentáre k tréningu">
            {log.workout_id ? <Comments targetType="workout" targetId={log.workout_id} clientId={client.id} trainerId={client.trainer_id} /> : <span className="muted">Tréning bol z plánu odstránený.</span>}
          </Card>
        </div>
      </div>
    </div>
  );
}
