import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { fetchFoods, fetchMealPlanFull } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { Button, ErrorBox, Spinner } from '../../components/ui';
import { MealPlanClientView } from '../../components/ClientViews';

export default function MealPlanPreview() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data, error } = useLoad(async () => ({ full: await fetchMealPlanFull(id!), foods: await fetchFoods() }), [id]);
  const foods = useMemo(() => new Map((data?.foods ?? []).map((f) => [f.id, f])), [data]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  return (
    <div>
      <div className="preview-banner">
        <span><b>Klientsky náhľad</b> – {data.full.plan.status === 'published' ? 'jedálniček je zverejnený' : 'koncept, klient ho zatiaľ nevidí'}</span>
        <Button size="sm" onClick={() => nav(`/t/jedalnicek/${id}`)}>Späť na úpravy</Button>
      </div>
      <div className="phone-frame">
        <h2 style={{ marginBottom: 10 }}>{data.full.plan.name}</h2>
        <MealPlanClientView full={data.full} foods={foods} />
      </div>
    </div>
  );
}
