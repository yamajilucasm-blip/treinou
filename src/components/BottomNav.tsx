import { NavLink } from 'react-router-dom';

const tabs = [
  { to: '/', label: 'Hoje', icon: '◉', end: true },
  { to: '/treino', label: 'Treino', icon: '▲', end: false },
  { to: '/comida', label: 'Comida', icon: '◆', end: false },
  { to: '/corpo', label: 'Corpo', icon: '●', end: false },
  { to: '/treinador', label: 'Treinador', icon: '✦', end: false },
  { to: '/mais', label: 'Mais', icon: '≡', end: false },
];

export default function BottomNav() {
  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-app/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto flex max-w-md justify-around">
        {tabs.map((t) => (
          <li key={t.to} className="flex-1">
            <NavLink
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                `flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium ${
                  isActive ? 'text-accent' : 'text-muted'
                }`
              }
            >
              <span aria-hidden className="text-lg leading-none">
                {t.icon}
              </span>
              {t.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
