import { Outlet } from 'react-router-dom';
import BottomNav from './BottomNav';

// Moldura do app: conteúdo rolável + navegação inferior fixa.
// Largura máxima ~mobile (390px) para não esticar em tela grande.
export default function AppLayout() {
  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col">
      <main className="flex-1 pb-28">
        <Outlet />
      </main>
      <BottomNav />
    </div>
  );
}
