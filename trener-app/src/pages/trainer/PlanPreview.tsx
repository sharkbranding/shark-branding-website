import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { fetchPlanFull } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { addDays, fmtDate, today } from '../../lib/dates';
import { currentPlanWeek } from '../../lib/training';
import { Button, ErrorBox, Spinner } from '../../components/ui';
import { WorkoutPreviewCard } from '../../components/ClientViews';

/** Náhľad plánu tak, ako ho uvidí klient (aj pre nezverejnený koncept). */
export default function PlanPreview() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data, error } = useLoad(() => fetchPlanFull(id!), [id]);
  const [week, setWeek] = useState<number | null>(null);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const w = week ?? currentPlanWeek(data.plan, today()) ?? 1;
  const list = data.workouts.filter((x) => x.week === w);
  return (
    <div>
      <div className="preview-banner">
        <span><b>Klientsky náhľad</b> – {data.plan.status === 'published' ? 'plán je zverejnený' : 'koncept, klient ho zatiaľ nevidí'}</span>
        <Button size="sm" onClick={() => nav(`/t/plan/${id}`)}>Späť na úpravy</Button>
      </div>
      <div className="phone-frame">
        <h2>{data.plan.name}</h2>
        {data.plan.description && <p className="small muted pre">{data.plan.description}</p>}
        <div className="week-bar">
          {Array.from({ length: data.plan.weeks }, (_, i) => i + 1).map((n) => (
            <button key={n} className={`week-pill ${n === w ? 'active' : ''}`} onClick={() => setWeek(n)}>
              {n}. týž.{data.plan.start_date ? ` ${fmtDate(addDays(data.plan.start_date, (n - 1) * 7)).slice(3)}` : ''}
            </button>
          ))}
        </div>
        <div className="stack">{list.map((x) => <WorkoutPreviewCard key={x.id} w={x} />)}</div>
      </div>
    </div>
  );
}
