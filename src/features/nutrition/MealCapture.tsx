import { useRef, useState } from 'react';
import { compressImage, uuid } from '../../lib/image';
import { supabase } from '../../lib/supabase';
import { analyzeMeal, MEAL_TYPES, saveMealFromAnalysis, uploadMealPhoto, type MealType } from './nutritionRepo';

type Step = 'tipo' | 'analisando' | 'erro';

// Foto do prato: escolhe o tipo de refeição, tira/escolhe a foto, a IA analisa e salva direto.
// Depois, a refeição continua editável (toque nela para ajustar os valores).
export default function MealCapture({ date, onSaved }: { date: string; onSaved: () => void }) {
  const [step, setStep] = useState<Step>('tipo');
  const [mealType, setMealType] = useState<MealType>('almoco');
  const [message, setMessage] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  async function onFile(file: File) {
    setStep('analisando');
    setMessage('Comprimindo a foto…');
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error('Sessão expirada. Entre de novo.');
      const blob = await compressImage(file);
      const path = `${auth.user.id}/${date}/${uuid()}.jpg`;

      setMessage('Enviando…');
      await uploadMealPhoto(path, blob);

      setMessage('Analisando com IA (leva uns segundos)…');
      const analysis = await analyzeMeal(path, mealType);

      setMessage('Salvando…');
      await saveMealFromAnalysis({ meal_date: date, meal_type: mealType, photo_path: path, analysis });
      onSaved();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Algo deu errado.');
      setStep('erro');
    }
  }

  return (
    <div className="space-y-5">
      {step === 'tipo' && (
        <>
          <div>
            <span className="label">Qual refeição?</span>
            <div className="grid grid-cols-2 gap-2">
              {MEAL_TYPES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMealType(m.value)}
                  className={`min-h-12 rounded-xl border font-medium ${
                    mealType === m.value ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-app'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            aria-label="Foto do prato"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) onFile(f);
            }}
          />
          <button className="btn-primary w-full" onClick={() => inputRef.current?.click()}>
            Tirar foto ou escolher
          </button>
        </>
      )}

      {step === 'analisando' && (
        <div role="status" className="flex flex-col items-center gap-3 py-10">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-line border-t-accent" />
          <p className="text-center text-sm text-muted">{message}</p>
        </div>
      )}

      {step === 'erro' && (
        <div className="space-y-4">
          <p className="text-sm text-danger">{message}</p>
          <button className="btn-ghost w-full" onClick={() => setStep('tipo')}>Tentar de novo</button>
        </div>
      )}
    </div>
  );
}
