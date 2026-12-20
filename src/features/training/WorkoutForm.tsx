import { useEffect, useMemo, useState } from 'react';
import type { Intensity } from '../../domain/load';
import { todayISO } from '../../lib/dates';
import { useSports } from '../profile/useSports';
import {
  createWorkout,
  lastSetsByExercise,
  listTemplates,
  type SetRow,
  type WorkoutTemplate,
} from './trainingRepo';

const INTENSITIES: { value: Intensity; label: string }[] = [
  { value: 'leve', label: 'Leve' },
  { value: 'moderado', label: 'Moderado' },
  { value: 'pesado', label: 'Pesado' },
];

interface ExerciseDraft {
  name: string;
  sets: { set_number: number; reps: string; weight: string }[];
}

// Registro de treino: 1) modalidade, duração, intensidade. Academia: escolhe a ficha
// e os exercícios já vêm com a última carga usada; você só ajusta o que mudou.
export default function WorkoutForm({
  onSaved,
  initialModality,
  initialTemplateName,
}: {
  onSaved: () => void;
  initialModality?: string;
  initialTemplateName?: string;
}) {
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const sports = useSports();
  const [modality, setModality] = useState<string>(initialModality ?? '');
  useEffect(() => {
    if (!modality && sports.length) setModality(sports[0]);
  }, [sports, modality]);
  const [date, setDate] = useState(todayISO());
  const [duration, setDuration] = useState('60');
  const [intensity, setIntensity] = useState<Intensity>('moderado');
  const [note, setNote] = useState('');
  const [templateId, setTemplateId] = useState<string>('');
  const [exercises, setExercises] = useState<ExerciseDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const isGym = modality === 'Academia';
  const template = useMemo(() => templates.find((t) => t.id === templateId) ?? null, [templates, templateId]);

  useEffect(() => {
    listTemplates()
      .then((t) => {
        setTemplates(t);
        const match = initialTemplateName ? t.find((x) => x.name === initialTemplateName) : undefined;
        if (match) setTemplateId(match.id);
      })
      .catch((e) => setError(e.message));
  }, [initialTemplateName]);

  // Ao escolher a ficha, preenche os exercícios com a última carga usada.
  useEffect(() => {
    if (!template) {
      setExercises([]);
      return;
    }
    const names = template.exercises.map((e) => e.name);
    lastSetsByExercise(names).then((last) => {
      setExercises(
        template.exercises.map((ex) => {
          const prev: SetRow[] = last[ex.name] ?? [];
          return {
            name: ex.name,
            sets: Array.from({ length: ex.target_sets }, (_, i) => {
              const p = prev[i];
              return {
                set_number: i + 1,
                reps: String(p?.reps ?? (parseInt(ex.target_reps, 10) || '')),
                weight: p?.weight_kg != null ? String(p.weight_kg) : ex.target_weight_kg != null ? String(ex.target_weight_kg) : '',
              };
            }),
          };
        }),
      );
    });
  }, [template]);

  function updateSet(ei: number, si: number, field: 'reps' | 'weight', value: string) {
    setExercises((list) =>
      list.map((ex, i) =>
        i !== ei
          ? ex
          : { ...ex, sets: ex.sets.map((s, j) => (j === si ? { ...s, [field]: value } : s)) },
      ),
    );
  }

  async function save() {
    setSaving(true);
    setError('');
    try {
      const minutes = Number(duration);
      if (!Number.isFinite(minutes) || minutes <= 0) throw new Error('Informe a duração em minutos.');
      const sets: SetRow[] = isGym
        ? exercises.flatMap((ex) =>
            ex.sets
              .filter((s) => s.reps !== '' || s.weight !== '')
              .map((s) => ({
                exercise: ex.name,
                set_number: s.set_number,
                reps: s.reps === '' ? null : Number(s.reps),
                weight_kg: s.weight === '' ? null : Number(s.weight.replace(',', '.')),
              })),
          )
        : [];
      await createWorkout({
        workout_date: date,
        modality,
        duration_min: Math.round(minutes),
        intensity,
        note: note.trim(),
        template_id: isGym && template ? template.id : null,
        sets,
      });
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
        <span className="label">Modalidade</span>
        <div className="flex flex-wrap gap-2">
          {sports.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setModality(m)}
              className={`min-h-11 rounded-xl border px-4 text-sm font-medium ${
                modality === m ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-app'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
        {!sports.includes(modality) && modality && (
          <p className="mt-2 text-sm text-muted">Modalidade: {modality}</p>
        )}
        <input
          className="field mt-2"
          placeholder="Outra modalidade (ex.: Corrida)"
          onBlur={(e) => e.target.value.trim() && setModality(e.target.value.trim())}
          aria-label="Outra modalidade"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="w-date">Data</label>
          <input id="w-date" type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="w-dur">Duração (min)</label>
          <input id="w-dur" type="number" inputMode="numeric" className="field" value={duration} onChange={(e) => setDuration(e.target.value)} />
        </div>
      </div>

      <div>
        <span className="label">Intensidade</span>
        <div className="grid grid-cols-3 gap-2">
          {INTENSITIES.map((i) => (
            <button
              key={i.value}
              type="button"
              onClick={() => setIntensity(i.value)}
              className={`min-h-12 rounded-xl border font-semibold ${
                intensity === i.value ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-app'
              }`}
            >
              {i.label}
            </button>
          ))}
        </div>
      </div>

      {isGym && (
        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="w-template">Ficha</label>
            <select id="w-template" className="field" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              <option value="">Escolha a ficha…</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            {templates.length === 0 && (
              <p className="mt-2 text-sm text-muted">Crie sua ficha em Mais → Ficha de academia.</p>
            )}
          </div>
          {exercises.map((ex, ei) => (
            <div key={ex.name} className="rounded-xl border border-line p-3">
              <p className="mb-2 font-medium">{ex.name}</p>
              <div className="grid grid-cols-[2.5rem_1fr_1fr] gap-2 text-xs text-muted">
                <span>Série</span>
                <span>Reps</span>
                <span>Carga (kg)</span>
              </div>
              {ex.sets.map((s, si) => (
                <div key={s.set_number} className="mt-1 grid grid-cols-[2.5rem_1fr_1fr] items-center gap-2">
                  <span className="text-sm text-muted">{s.set_number}</span>
                  <input
                    aria-label={`${ex.name} série ${s.set_number} repetições`}
                    type="number"
                    inputMode="numeric"
                    className="field min-h-11 px-3"
                    value={s.reps}
                    onChange={(e) => updateSet(ei, si, 'reps', e.target.value)}
                  />
                  <input
                    aria-label={`${ex.name} série ${s.set_number} carga`}
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    className="field min-h-11 px-3"
                    value={s.weight}
                    onChange={(e) => updateSet(ei, si, 'weight', e.target.value)}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      <div>
        <label className="label" htmlFor="w-note">Observação (opcional)</label>
        <input id="w-note" className="field" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}
      <button className="btn-primary w-full" onClick={save} disabled={saving}>
        {saving ? 'Salvando…' : 'Salvar treino'}
      </button>
    </div>
  );
}
