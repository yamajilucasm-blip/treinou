import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/States';
import { getOrCreateProfile, saveProfile, type Profile, type ProfileInput, type Sex } from './profileRepo';
import { SPORTS } from '../../lib/sports';

type LoadState = 'loading' | 'ready' | 'error';

export default function ProfilePage() {
  const navigate = useNavigate();
  const [state, setState] = useState<LoadState>('loading');
  const [error, setError] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [form, setForm] = useState<ProfileInput | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  async function load() {
    setState('loading');
    setError('');
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error('Sessão expirada. Entre de novo.');
      setUserId(data.user.id);
      const profile: Profile = await getOrCreateProfile(data.user.id);
      setForm(toInput(profile));
      setState('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro desconhecido');
      setState('error');
    }
  }

  useEffect(() => {
    load();
  }, []);

  function set<K extends keyof ProfileInput>(key: K, value: ProfileInput[K]) {
    setForm((f) => (f ? { ...f, [key]: value } : f));
    setSavedMsg('');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form || !userId) return;
    setSaving(true);
    setSavedMsg('');
    try {
      const saved = await saveProfile(userId, normalize(form));
      setForm(toInput(saved));
      setSavedMsg('Perfil salvo.');
    } catch (err) {
      setSavedMsg(err instanceof Error ? `Não salvou: ${err.message}` : 'Não salvou.');
    } finally {
      setSaving(false);
    }
  }

  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');

  async function savePassword() {
    setPwMsg('');
    if (newPassword.length < 8) {
      setPwMsg('Use pelo menos 8 caracteres.');
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      setPwMsg(`Não salvou: ${error.message}`);
      return;
    }
    setNewPassword('');
    setPwMsg('Senha salva. Use-a para entrar daqui pra frente.');
  }

  async function signOut() {
    await supabase.auth.signOut();
    navigate('/');
  }

  return (
    <>
      <PageHeader title="Perfil" subtitle="Seus dados base. Tudo aqui é editável." />
      <div className="space-y-4 px-5 pt-2">
        {state === 'loading' && <LoadingState label="Carregando perfil…" />}
        {state === 'error' && <ErrorState message={error} onRetry={load} />}
        {state === 'ready' && form && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="card space-y-4">
              <Field label="Seu nome">
                <input
                  className="field"
                  value={form.name}
                  placeholder="Como quer ser chamado"
                  onChange={(e) => set('name', e.target.value)}
                />
              </Field>
              <Field label="Sexo (para cálculo de metas)">
                <select
                  className="field"
                  value={form.sex}
                  onChange={(e) => set('sex', e.target.value as Sex)}
                >
                  <option value="masculino">Masculino</option>
                  <option value="feminino">Feminino</option>
                  <option value="outro">Outro</option>
                </select>
              </Field>
              <Field label="Data de nascimento">
                <input
                  type="date"
                  className="field"
                  value={form.birth_date ?? ''}
                  onChange={(e) => set('birth_date', e.target.value || null)}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Altura (cm)">
                  <input
                    type="number"
                    inputMode="decimal"
                    className="field"
                    value={form.height_cm ?? ''}
                    onChange={(e) => set('height_cm', toNumberOrNull(e.target.value))}
                  />
                </Field>
                <Field label="Peso (kg)">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    className="field"
                    value={form.weight_kg ?? ''}
                    onChange={(e) => set('weight_kg', toNumberOrNull(e.target.value))}
                  />
                </Field>
              </div>
              <Field label="Meta de sono (horas)">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  className="field"
                  value={form.sleep_goal_h}
                  onChange={(e) => set('sleep_goal_h', Number(e.target.value))}
                />
              </Field>
              <Field label="Esportes que você pratica">
                <div className="flex flex-wrap gap-2">
                  {SPORTS.map((sp) => {
                    const on = form.sports.includes(sp);
                    return (
                      <button
                        key={sp}
                        type="button"
                        aria-pressed={on}
                        onClick={() => set('sports', on ? form.sports.filter((x) => x !== sp) : [...form.sports, sp])}
                        className={`min-h-10 rounded-full border px-3 text-sm ${on ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-app text-zinc-300'}`}
                      >
                        {sp}
                      </button>
                    );
                  })}
                </div>
              </Field>
              <Field label="Objetivos (um por linha)">
                <textarea
                  rows={3}
                  className="field"
                  value={form.goals.join('\n')}
                  onChange={(e) => set('goals', e.target.value.split('\n'))}
                />
              </Field>
              <Field label="Observações de saúde e treino">
                <textarea
                  rows={4}
                  className="field"
                  value={form.health_notes}
                  onChange={(e) => set('health_notes', e.target.value)}
                />
              </Field>
            </div>

            <div className="sticky bottom-24 space-y-2">
              <button type="submit" className="btn-primary w-full shadow-lg" disabled={saving}>
                {saving ? 'Salvando…' : 'Salvar perfil'}
              </button>
              {savedMsg && <p className="text-center text-sm text-muted">{savedMsg}</p>}
            </div>
          </form>
        )}

        {state === 'ready' && !form && (
          <EmptyState title="Perfil vazio">Preencha os campos acima.</EmptyState>
        )}

        <section className="card space-y-3">
          <p className="font-semibold">Senha de acesso</p>
          <p className="text-sm text-muted">Depois de criar a senha, você entra sem precisar de e-mail.</p>
          <input type="password" className="field" placeholder="Nova senha (mín. 8 caracteres)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} aria-label="Nova senha" autoComplete="new-password" />
          <button className="btn-ghost w-full" onClick={savePassword}>Salvar senha</button>
          {pwMsg && <p className="text-sm text-muted">{pwMsg}</p>}
        </section>

        <div className="pt-4">
          <button className="btn-ghost w-full text-danger" onClick={signOut}>
            Sair da conta
          </button>
        </div>
      </div>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}

function toInput(p: Profile): ProfileInput {
  return {
    name: p.name,
    sex: p.sex ?? 'masculino',
    birth_date: p.birth_date,
    height_cm: p.height_cm,
    weight_kg: p.weight_kg,
    sleep_goal_h: p.sleep_goal_h,
    health_notes: p.health_notes,
    goals: p.goals ?? [],
    sports: p.sports ?? [],
    timezone: p.timezone,
  };
}

function normalize(f: ProfileInput): ProfileInput {
  return {
    ...f,
    name: f.name.trim(),
    health_notes: f.health_notes.trim(),
    goals: f.goals.map((g) => g.trim()).filter(Boolean),
    sports: f.sports,
  };
}

function toNumberOrNull(v: string): number | null {
  if (v.trim() === '') return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
