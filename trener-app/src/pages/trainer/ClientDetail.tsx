import { useNavigate, useParams } from 'react-router-dom';
import { fetchClient } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { COOP_LABEL, STATUS_LABEL } from '../../lib/labels';
import { supabase } from '../../lib/supabase';
import { Avatar, Badge, ErrorBox, PageHeader, Spinner, Tabs } from '../../components/ui';
import { Chat } from '../../components/Chat';
import { ProgressView } from '../../components/ProgressView';
import { InBodyCard } from '../../components/InBody';
import { ProgressPhotos } from '../../components/ProgressPhotos';
import { HabitsTrainer } from '../../components/Habits';
import { CalorieBurnCard } from '../../components/CalorieBurn';
import OverviewTab from './client/OverviewTab';
import TrainingTab from './client/TrainingTab';
import NutritionTab from './client/NutritionTab';
import CheckinsTab from './client/CheckinsTab';
import CalendarTab from './client/CalendarTab';
import PaymentsTab from './client/PaymentsTab';
import SettingsTab from './client/SettingsTab';
import type { MessageTemplate } from '../../lib/types';

const TABS = [
  { key: 'profil', label: 'Profil' },
  { key: 'treningy', label: 'Tréningy' },
  { key: 'jedalnicek', label: 'Jedálniček' },
  { key: 'checkiny', label: 'Check-iny' },
  { key: 'pokrok', label: 'Pokrok' },
  { key: 'terminy', label: 'Termíny' },
  { key: 'platby', label: 'Platby' },
  { key: 'spravy', label: 'Správy' },
  { key: 'nastavenia', label: 'Nastavenia' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

export default function ClientDetail() {
  const { id, tab = 'profil' } = useParams();
  const nav = useNavigate();
  const { data: client, error, reload } = useLoad(() => fetchClient(id!), [id]);
  const { data: templates } = useLoad(async () => ((await supabase.from('message_templates').select('*').order('title')).data ?? []) as MessageTemplate[], []);
  if (error) return <ErrorBox error={error} />;
  if (!client) return <Spinner />;
  const t = (TABS.some((x) => x.key === tab) ? tab : 'profil') as TabKey;
  return (
    <div>
      <PageHeader back="/t/klienti"
        title={<span className="row"><Avatar name={client.full_name} size={34} /> {client.full_name}</span>}
        subtitle={<span className="row" style={{ marginTop: 4 }}>
          <Badge tone={client.status === 'active' ? 'green' : client.status === 'paused' ? 'amber' : 'gray'}>{STATUS_LABEL[client.status]}</Badge>
          <Badge tone="teal">{COOP_LABEL[client.cooperation]}</Badge>
          {client.user_id ? <Badge tone="blue">Má prístup do zóny</Badge> : client.invited_at ? <Badge>Pozvaný</Badge> : <Badge>Bez účtu</Badge>}
        </span>} />
      <Tabs tabs={TABS.map((x) => ({ key: x.key, label: x.label }))} value={t} onChange={(k) => nav(`/t/klienti/${client.id}/${k}`)} />
      {t === 'profil' && <OverviewTab client={client} onChanged={reload} />}
      {t === 'treningy' && <TrainingTab client={client} />}
      {t === 'jedalnicek' && <NutritionTab client={client} onChanged={reload} />}
      {t === 'checkiny' && <CheckinsTab client={client} onChanged={reload} />}
      {t === 'pokrok' && <div className="stack"><ProgressPhotos client={client} trainer /><HabitsTrainer client={client} /><InBodyCard client={client} /><CalorieBurnCard client={client} /><ProgressView clientId={client.id} /></div>}
      {t === 'terminy' && <CalendarTab client={client} />}
      {t === 'platby' && <PaymentsTab client={client} />}
      {t === 'spravy' && <div className="card"><div className="card-body"><Chat clientId={client.id} trainerId={client.trainer_id} clientName={client.full_name} templates={templates} /></div></div>}
      {t === 'nastavenia' && <SettingsTab client={client} onChanged={reload} />}
    </div>
  );
}
