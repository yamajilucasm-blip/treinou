import { useState } from 'react';
import { addPain } from '../training/trainingRepo';

export const PAIN_REGIONS = [
  'joelho esq.',
  'joelho dir.',
  'ombro esq.',
  'ombro dir.',
  'lombar',
  'pescoço',
  'cotovelo',
  'punho/mão',
  'tornozelo',
  'quadril',
  'outro',
] as const;

// Registro de dor localizada: região, intensidade 0–10 e observação.
export default function PainForm({ today, onSaved }: { today: string; onSaved: () => void }) {
  const [region, setRegion] = useState<string>('joelho esq.');
  const [intensity, setIntensity] = useState(3);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setSaving(true);
    setError('');
    try {
      await addPain({ region, intensity, note: note.trim(), logged_on: today });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não salvou.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <label className="label" htmlFor="pain-region">Onde dói</label>
        <select id="pain-region" className="field" value={region} onChange={(e) => setRegion(e.target.value)}>
          {PAIN_REGIONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>

      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <span className="font-medium">Intensidade</span>
          <span className={`text-2xl font-bold tabular-nums ${intensity >= 6 ? 'text-danger' : ''}`}>{intensity}/10</span>
        </div>
        <input
          type="range"
          min={0}
          max={10}
          step={1}
          aria-label="Intensidade da dor"
          value={intensity}
          onChange={(e) => setIntensity(Number(e.target.value))}
          className="w-full accent-[#c6ff3d]"
        />
        {intensity >= 6 && region.startsWith('joelho') && (
          <p className="mt-2 text-sm text-danger">Dor ≥ 6 no joelho: hoje o app sugere evitar jiu-jitsu e tênis.</p>
        )}
      </div>

      <div>
        <label className="label" htmlFor="pain-note">Observação (opcional)</label>
        <input id="pain-note" className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: dói ao agachar" />
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}
      <button className="btn-primary w-full" onClick={save} disabled={saving}>
        {saving ? 'Salvando…' : 'Registrar dor'}
      </button>
    </div>
  );
}
