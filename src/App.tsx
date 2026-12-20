import { Route, Routes } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import { LoadingState, ErrorState } from './components/States';
import LoginPage from './features/auth/LoginPage';
import { useSession } from './features/auth/useSession';
import ProfilePage from './features/profile/ProfilePage';
import { isSupabaseConfigured } from './lib/supabase';
import ComidaPage from './features/nutrition/ComidaPage';
import BodyPage from './features/body/BodyPage';
import HojePage from './pages/HojePage';
import TreinoPage from './features/training/TreinoPage';
import MaisPage from './pages/MaisPage';
import RemindersPage from './features/reminders/RemindersPage';
import WeeklyReviewPage from './features/reviews/WeeklyReviewPage';
import ExportPage from './features/export/ExportPage';
import CoachPage from './features/coach/CoachPage';
import GroupPage from './features/group/GroupPage';
import OfflineBanner from './components/OfflineBanner';
import { startQueueSync } from './lib/offlineQueue';
import { useEffect } from 'react';

export default function App() {
  const { session, loading } = useSession();
  useEffect(() => {
    startQueueSync();
  }, []);

  if (!isSupabaseConfigured) {
    return (
      <div className="mx-auto flex min-h-full max-w-md flex-col justify-center px-6">
        <ErrorState
          message="Falta configurar o Supabase. Crie o arquivo .env.local com VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY (veja o README)."
        />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-full items-center justify-center">
        <LoadingState label="Abrindo o TREINOU…" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="mx-auto min-h-full max-w-md">
        <LoginPage />
      </div>
    );
  }

  return (
    <>
      <OfflineBanner />
      <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HojePage />} />
        <Route path="treino" element={<TreinoPage />} />
        <Route path="comida" element={<ComidaPage />} />
        <Route path="corpo" element={<BodyPage />} />
        <Route path="mais" element={<MaisPage />} />
        <Route path="mais/perfil" element={<ProfilePage />} />
        <Route path="mais/lembretes" element={<RemindersPage />} />
        <Route path="mais/analise" element={<WeeklyReviewPage />} />
        <Route path="mais/exportar" element={<ExportPage />} />
        <Route path="mais/treinador" element={<CoachPage mode="treinador" />} />
        <Route path="mais/performance" element={<CoachPage mode="performance" />} />
        <Route path="mais/campeonato" element={<GroupPage />} />
      </Route>
      </Routes>
    </>
  );
}
