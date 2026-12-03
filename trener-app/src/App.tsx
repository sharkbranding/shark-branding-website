import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { isConfigured } from './lib/supabase';
import { Spinner } from './components/ui';
import { TrainerLayout } from './components/TrainerLayout';
import { ClientLayout } from './components/ClientLayout';
import Login from './pages/Login';
import SetPassword from './pages/SetPassword';
import Register from './pages/Register';
import Invite from './pages/Invite';

const Dashboard = lazy(() => import('./pages/trainer/Dashboard'));
const Clients = lazy(() => import('./pages/trainer/Clients'));
const ClientNew = lazy(() => import('./pages/trainer/ClientNew'));
const ClientDetail = lazy(() => import('./pages/trainer/ClientDetail'));
const PlanBuilder = lazy(() => import('./pages/trainer/PlanBuilder'));
const PlanPreview = lazy(() => import('./pages/trainer/PlanPreview'));
const MealPlanBuilder = lazy(() => import('./pages/trainer/MealPlanBuilder'));
const MealPlanPreview = lazy(() => import('./pages/trainer/MealPlanPreview'));
const CheckinReview = lazy(() => import('./pages/trainer/CheckinReview'));
const CalendarPage = lazy(() => import('./pages/trainer/CalendarPage'));
const Library = lazy(() => import('./pages/trainer/Library'));
const Messages = lazy(() => import('./pages/trainer/Messages'));
const Payments = lazy(() => import('./pages/trainer/Payments'));
const Settings = lazy(() => import('./pages/trainer/Settings'));
const WorkoutLogView = lazy(() => import('./pages/trainer/WorkoutLogView'));
const TrainerWorkoutLog = lazy(() => import('./pages/trainer/TrainerWorkoutLog'));

const ClientHome = lazy(() => import('./pages/client/ClientHome'));
const ClientTraining = lazy(() => import('./pages/client/ClientTraining'));
const ClientWorkout = lazy(() => import('./pages/client/ClientWorkout'));
const ClientNutrition = lazy(() => import('./pages/client/ClientNutrition'));
const ClientCheckin = lazy(() => import('./pages/client/ClientCheckin'));
const ClientProgress = lazy(() => import('./pages/client/ClientProgress'));
const ClientAppointments = lazy(() => import('./pages/client/ClientAppointments'));
const ClientMessages = lazy(() => import('./pages/client/ClientMessages'));
const ClientIntake = lazy(() => import('./pages/client/ClientIntake'));

function RequireRole({ role, children }: { role: 'trainer' | 'client'; children: JSX.Element }) {
  const { loading, session, profile } = useAuth();
  const loc = useLocation();
  if (loading) return <Spinner />;
  if (!session) return <Navigate to="/prihlasenie" state={{ from: loc.pathname }} replace />;
  if (!profile) return <Spinner label="Načítavam profil…" />;
  if (profile.role !== role) return <Navigate to={profile.role === 'trainer' ? '/t' : '/k'} replace />;
  return children;
}

function Home() {
  const { loading, session, profile } = useAuth();
  if (loading) return <Spinner />;
  if (!session) return <Navigate to="/prihlasenie" replace />;
  if (!profile) return <Spinner label="Načítavam profil…" />;
  return <Navigate to={profile.role === 'trainer' ? '/t' : '/k'} replace />;
}

export default function App() {
  if (!isConfigured) {
    return (
      <div className="auth-wrap"><div className="auth-card">
        <h2>Chýba konfigurácia</h2>
        <p className="muted">Nastavte premenné prostredia <code>VITE_SUPABASE_URL</code> a <code>VITE_SUPABASE_ANON_KEY</code> (pozri README).</p>
      </div></div>
    );
  }
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/prihlasenie" element={<Login />} />
        <Route path="/registracia" element={<Register />} />
        <Route path="/nastavit-heslo" element={<SetPassword />} />
        <Route path="/pozvanka/:token" element={<Invite />} />

        <Route path="/t" element={<RequireRole role="trainer"><TrainerLayout /></RequireRole>}>
          <Route index element={<Dashboard />} />
          <Route path="klienti" element={<Clients />} />
          <Route path="klienti/novy" element={<ClientNew />} />
          <Route path="klienti/:id" element={<ClientDetail />} />
          <Route path="klienti/:id/:tab" element={<ClientDetail />} />
          <Route path="plan/:id" element={<PlanBuilder />} />
          <Route path="plan/:id/nahlad" element={<PlanPreview />} />
          <Route path="jedalnicek/:id" element={<MealPlanBuilder />} />
          <Route path="jedalnicek/:id/nahlad" element={<MealPlanPreview />} />
          <Route path="checkin/:id" element={<CheckinReview />} />
          <Route path="zaznam/:id" element={<WorkoutLogView />} />
          <Route path="zapis/:workoutId" element={<TrainerWorkoutLog />} />
          <Route path="kalendar" element={<CalendarPage />} />
          <Route path="kniznica" element={<Library />} />
          <Route path="kniznica/:tab" element={<Library />} />
          <Route path="spravy" element={<Messages />} />
          <Route path="spravy/:clientId" element={<Messages />} />
          <Route path="platby" element={<Payments />} />
          <Route path="nastavenia" element={<Settings />} />
        </Route>

        <Route path="/k" element={<RequireRole role="client"><ClientLayout /></RequireRole>}>
          <Route index element={<ClientHome />} />
          <Route path="trening" element={<ClientTraining />} />
          <Route path="trening/:workoutId" element={<ClientWorkout />} />
          <Route path="jedalnicek" element={<ClientNutrition />} />
          <Route path="checkin" element={<ClientCheckin />} />
          <Route path="pokrok" element={<ClientProgress />} />
          <Route path="terminy" element={<ClientAppointments />} />
          <Route path="spravy" element={<ClientMessages />} />
          <Route path="dotaznik" element={<ClientIntake />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
