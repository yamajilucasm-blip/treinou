import { Link } from 'react-router-dom';
import { PageHeader } from '../components/States';

const items = [
  { to: '/mais/perfil', label: 'Perfil', hint: 'Seus dados e metas base' },
  { to: '/comida', label: 'Metas e suplementos', hint: 'Calorias, macros e checklist diário' },
  { to: '/treino', label: 'Ficha de academia', hint: 'Abra o Treino e toque em “Fichas de academia”' },
  { to: '/mais/lembretes', label: 'Lembretes', hint: 'Notificações e horários' },
  { to: '/mais/campeonato', label: 'Campeonato da família', hint: 'Ranking de hábitos entre vocês' },
  { to: '/mais/treinador', label: 'Treinador', hint: 'Ficha de academia e mobilidade pelos seus objetivos' },
  { to: '/mais/performance', label: 'Assessor de performance', hint: 'Analisa todos os seus dados e recomenda ações' },
  { to: '/mais/analise', label: 'Análise semanal', hint: 'Resumo da semana pela IA' },
  { to: '/mais/exportar', label: 'Exportar meus dados', hint: 'JSON e CSV' },
];

export default function MaisPage() {
  return (
    <>
      <PageHeader title="Mais" />
      <ul className="space-y-3 px-5">
        {items.map((it) => (
          <li key={it.label}>
            <Link to={it.to} className="card block active:scale-[0.99]">
              <p className="font-semibold">{it.label}</p>
              <p className="text-sm text-muted">{it.hint}</p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
