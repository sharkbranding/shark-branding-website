import { useMemo, useState } from 'react';
import { supabase, must } from '../../lib/supabase';
import { fetchFoods, fetchMealPlanFull } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import type { MealPlan } from '../../lib/types';
import { Spinner } from '../../components/ui';
import { CalorieCalculator } from '../../components/CalorieCalculator';
import { useAuth } from '../../lib/auth';
import { MealPlanClientView } from '../../components/ClientViews';

export default function ClientNutrition() {
  const { data } = useLoad(async () => {
    const plans = must(await supabase.from('meal_plans').select('*').eq('status', 'published').order('published_at', { ascending: false })) as MealPlan[];
    return { plans, foods: await fetchFoods() };
  }, []);
  const [planId, setPlanId] = useState<string | null>(null);
  const selected = planId ?? data?.plans[0]?.id ?? null;
  const { data: full } = useLoad(async () => (selected ? fetchMealPlanFull(selected) : null), [selected]);
  const foods = useMemo(() => new Map((data?.foods ?? []).map((f) => [f.id, f])), [data]);
  const { client } = useAuth();
  if (!data) return <Spinner />;
  if (!data.plans.length) return <div className="stack"><CalorieCalculator client={client!} /><p className="muted small" style={{ textAlign: 'center' }}>Tréner ti zatiaľ nezverejnil jedálniček.</p></div>;
  return (
    <div className="stack">
      <CalorieCalculator client={client!} />
      {data.plans.length > 1 && <select className="input" value={selected ?? ''} onChange={(e) => setPlanId(e.target.value)}>{data.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
      <h2>{full?.plan.name}</h2>
      {full ? <MealPlanClientView full={full} foods={foods} /> : <Spinner />}
    </div>
  );
}
