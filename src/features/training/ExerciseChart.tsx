import { useEffect, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { formatDateBR } from '../../lib/dates';
import { exerciseHistory } from './trainingRepo';

// Evolução de carga por exercício: carga máxima por sessão.
export default function ExerciseChart({ exercises }: { exercises: string[] }) {
  const [selected, setSelected] = useState(exercises[0] ?? '');
  const [points, setPoints] = useState<{ date: string; maxKg: number }[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!selected) return;
    setPoints(null);
    setError('');
    exerciseHistory(selected)
      .then(setPoints)
      .catch((e) => setError(e.message));
  }, [selected]);

  if (exercises.length === 0) {
    return <EmptyState title="Sem exercícios ainda">Crie uma ficha para ver a evolução de carga.</EmptyState>;
  }

  return (
    <div className="card space-y-3">
      <select className="field" value={selected} onChange={(e) => setSelected(e.target.value)} aria-label="Exercício">
        {exercises.map((e) => (
          <option key={e} value={e}>{e}</option>
        ))}
      </select>
      {error && <ErrorState message={error} />}
      {!error && !points && <LoadingState label="Carregando evolução…" />}
      {points && points.length === 0 && <p className="py-6 text-center text-sm text-muted">Sem cargas registradas para este exercício.</p>}
      {points && points.length > 0 && (
        <div className="h-56 w-full">
          <ResponsiveContainer>
            <LineChart data={points} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid stroke="#26282e" vertical={false} />
              <XAxis dataKey="date" tickFormatter={(d: string) => formatDateBR(d).slice(0, 5)} stroke="#8a8f99" fontSize={11} />
              <YAxis stroke="#8a8f99" fontSize={11} domain={['dataMin - 5', 'dataMax + 5']} />
              <Tooltip
                contentStyle={{ background: '#17181c', border: '1px solid #26282e', borderRadius: 12 }}
                labelFormatter={(d) => formatDateBR(String(d))}
                formatter={(v) => [`${v} kg`, 'Carga máx.']}
              />
              <Line type="monotone" dataKey="maxKg" stroke="#c6ff3d" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
