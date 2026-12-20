import { useState } from 'react';
import ScaleInput from '../../components/ScaleInput';
import { upsertCheckin, type CheckinRow } from '../training/trainingRepo';

export const EMPTY_CHECKIN: Omit<CheckinRow, 'checkin_date'> = {
  sleep_hours: 7,
  sleep_quality: 3,
  energy: 3,
  muscle_soreness: 2,
  mood: 3,
  stress: 2,
};

// Check-in da manhã: ~20 segundos. Um por dia; pode editar depois.
export default function CheckinForm({
  date,
  initial,
  onSaved,
}: {
  date: string;
  initial: CheckinRow | null;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<Omit<CheckinRow, 'checkin_date'>>(
    initial ? { ...initial } : EMPTY_CHECKIN,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = <K extends keyof typeof values>(k: K, v: (typeof values)[K]) =>
    setValues((s) => ({ ...s, [k]: v }));

  async function save() {
    setSaving(true);
    setError('');
    try {
      await upsertCheckin({ ...values, checkin_date: date });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não salvou.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="font-medium">Horas dormidas</span>
          <span className="text-2xl font-bold tabular-nums">{String(values.sleep_hours).replace('.', ',')}h</span>
        </div>
        <div className="grid grid-cols-[3.5rem_1fr_3.5rem] gap-2">
          <button
            type="button"
            aria-label="Diminuir horas"
            className="btn-ghost text-xl"
            onClick={() => set('sleep_hours', Math.max(0, values.sleep_hours - 0.5))}
          >
            −
          </button>
          <input
            type="range"
            min={0}
            max={12}
            step={0.5}
            aria-label="Horas dormidas"
            value={values.sleep_hours}
            onChange={(e) => set('sleep_hours', Number(e.target.value))}
            className="accent-[#c6ff3d]"
          />
          <button
            type="button"
            aria-label="Aumentar horas"
            className="btn-ghost text-xl"
            onClick={() => set('sleep_hours', Math.min(12, values.sleep_hours + 0.5))}
          >
            +
          </button>
        </div>
      </div>

      <ScaleInput label="Qualidade do sono" lowLabel="Ruim" highLabel="Ótima" value={values.sleep_quality} onChange={(v) => set('sleep_quality', v)} />
      <ScaleInput label="Energia" lowLabel="Sem energia" highLabel="Cheio de energia" value={values.energy} onChange={(v) => set('energy', v)} />
      <ScaleInput label="Dor muscular geral" lowLabel="Nenhuma" highLabel="Muita" value={values.muscle_soreness} onChange={(v) => set('muscle_soreness', v)} />
      <ScaleInput label="Humor" lowLabel="Baixo" highLabel="Ótimo" value={values.mood} onChange={(v) => set('mood', v)} />
      <ScaleInput label="Estresse" lowLabel="Tranquilo" highLabel="Muito" value={values.stress} onChange={(v) => set('stress', v)} />

      {error && <p className="text-sm text-danger">{error}</p>}
      <button className="btn-primary w-full" onClick={save} disabled={saving}>
        {saving ? 'Salvando…' : initial ? 'Atualizar check-in' : 'Salvar check-in'}
      </button>
    </div>
  );
}
