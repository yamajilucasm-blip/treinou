import { useRef, useState } from 'react';
import { compressImage, uuid } from '../../lib/image';
import { supabase } from '../../lib/supabase';
import { analyzeMeal, MEAL_TYPES, saveMealFromAnalysis, uploadMealPhoto, type MealType } from './nutritionRepo';

type Step = 'tipo' | 'analisando' | 'erro';

// Minimal typing for the browser speech recognition API (not in lib.dom for all targets).
interface SpeechRec {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function getSpeechRecognition(): (new () => SpeechRec) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// Foto do prato ou descrição (texto/áudio): escolhe o tipo de refeição, a IA analisa e salva direto.
// Depois, a refeição continua editável (toque nela para ajustar os valores).
export default function MealCapture({ date, onSaved }: { date: string; onSaved: () => void }) {
  const [step, setStep] = useState<Step>('tipo');
  const [mealType, setMealType] = useState<MealType>('almoco');
  const [message, setMessage] = useState('');
  const [description, setDescription] = useState('');
  const [listening, setListening] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRec | null>(null);
  const canDictate = getSpeechRecognition() !== null;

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
      const analysis = await analyzeMeal({ photoPath: path }, mealType);

      setMessage('Salvando…');
      await saveMealFromAnalysis({ meal_date: date, meal_type: mealType, photo_path: path, analysis });
      onSaved();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Algo deu errado.');
      setStep('erro');
    }
  }

  async function onDescription() {
    const text = description.trim();
    if (!text) return;
    setStep('analisando');
    setMessage('Analisando o que você comeu (leva uns segundos)…');
    try {
      const analysis = await analyzeMeal({ description: text }, mealType);
      setMessage('Salvando…');
      await saveMealFromAnalysis({ meal_date: date, meal_type: mealType, photo_path: null, analysis });
      onSaved();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Algo deu errado.');
      setStep('erro');
    }
  }

  function toggleDictation() {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const Ctor = getSpeechRecognition();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = 'pt-BR';
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript ?? '';
      if (transcript) setDescription((d) => (d ? `${d.trim()} ${transcript}` : transcript));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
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

          <div className="space-y-2">
            <label htmlFor="meal-description" className="label">Ou descreva o que comeu</label>
            <textarea
              id="meal-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: 1 concha de arroz, 1 concha de feijão, 150 g de frango grelhado e salada"
              className="w-full rounded-xl border border-line bg-app p-3 text-sm"
            />
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <button className="btn-ghost" onClick={onDescription} disabled={!description.trim()}>
                Analisar descrição
              </button>
              {canDictate && (
                <button
                  type="button"
                  className={`min-h-12 rounded-xl border px-4 font-medium ${
                    listening ? 'border-danger text-danger' : 'border-line bg-app'
                  }`}
                  onClick={toggleDictation}
                  aria-pressed={listening}
                >
                  {listening ? 'Ouvindo…' : 'Falar'}
                </button>
              )}
            </div>
            {!canDictate && (
              <p className="text-xs text-muted">Ditar por voz não é suportado neste navegador. Use o teclado do celular (microfone).</p>
            )}
          </div>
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
