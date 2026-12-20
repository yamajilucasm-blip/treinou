import { useEffect, useState } from 'react';
import { ErrorState, LoadingState, PageHeader } from '../../components/States';
import { supabase } from '../../lib/supabase';

type Kind = 'checkin' | 'suplementos' | 'refeicoes' | 'agua';

const KINDS: { kind: Kind; label: string; hint: string; defaultTime: string | null }[] = [
  { kind: 'checkin', label: 'Check-in da manhã', hint: 'Padrão 7h30', defaultTime: '07:30' },
  { kind: 'suplementos', label: 'Suplementos', hint: 'Usa o horário de cada suplemento', defaultTime: null },
  { kind: 'refeicoes', label: 'Foto das refeições', hint: 'Padrão 12h30 e 20h', defaultTime: '12:30' },
  { kind: 'agua', label: 'Água', hint: 'A cada 2h, 9h–21h, só se estiver abaixo do esperado', defaultTime: null },
];

const VAPID_PUBLIC = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

interface SettingRow {
  kind: Kind;
  enabled: boolean;
  time_of_day: string | null;
}

// Lembretes: ligar/desligar e horário. Ativar exige permitir notificações no celular.
export default function RemindersPage() {
  const [rows, setRows] = useState<SettingRow[] | null>(null);
  const [error, setError] = useState('');
  const [pushState, setPushState] = useState<'checando' | 'ativo' | 'inativo' | 'indisponivel'>('checando');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    load();
    checkPush();
  }, []);

  async function load() {
    setError('');
    const { data, error: err } = await supabase
      .from('reminder_settings')
      .select('kind, enabled, time_of_day');
    if (err) return setError(err.message);
    setRows((data ?? []) as SettingRow[]);
  }

  async function checkPush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !VAPID_PUBLIC) {
      setPushState('indisponivel');
      return;
    }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    setPushState(sub ? 'ativo' : 'inativo');
  }

  async function enablePush() {
    setMsg('');
    try {
      if (!VAPID_PUBLIC) throw new Error('Chave pública de notificações não configurada (VITE_VAPID_PUBLIC_KEY).');
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Permissão de notificação negada. Libere nas configurações do celular.');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC) as unknown as BufferSource,
      });
      const json = sub.toJSON();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user || !json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error('Assinatura incompleta.');
      const { error: err } = await supabase.from('push_subscriptions').upsert(
        {
          user_id: auth.user.id,
          endpoint: json.endpoint,
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
          user_agent: navigator.userAgent.slice(0, 200),
        },
        { onConflict: 'endpoint' },
      );
      if (err) throw new Error(err.message);
      setPushState('ativo');
      setMsg('Notificações ativadas neste aparelho.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Não consegui ativar.');
    }
  }

  async function update(kind: Kind, patch: Partial<SettingRow>) {
    const current = rows?.find((r) => r.kind === kind);
    const def = KINDS.find((k) => k.kind === kind)!;
    const next: SettingRow = {
      kind,
      enabled: patch.enabled ?? current?.enabled ?? true,
      time_of_day: patch.time_of_day !== undefined ? patch.time_of_day : current?.time_of_day ?? def.defaultTime,
    };
    setRows((list) => {
      const others = (list ?? []).filter((r) => r.kind !== kind);
      return [...others, next];
    });
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const { error: err } = await supabase
      .from('reminder_settings')
      .upsert({ user_id: auth.user.id, ...next }, { onConflict: 'user_id,kind' });
    if (err) setError(err.message);
  }

  if (error && !rows) return <ErrorState message={error} onRetry={load} />;
  if (!rows) return <LoadingState label="Carregando lembretes…" />;

  return (
    <>
      <PageHeader title="Lembretes" subtitle="Notificações no seu celular, no horário que você escolher" />
      <div className="space-y-4 px-5 pt-2">
        <section className="card space-y-3">
          <p className="font-semibold">Notificações deste aparelho</p>
          {pushState === 'indisponivel' && (
            <p className="text-sm text-muted">Este navegador não suporta notificações. No Android, instale o app pelo Chrome (Adicionar à tela inicial).</p>
          )}
          {pushState === 'inativo' && (
            <button className="btn-primary w-full" onClick={enablePush}>Permitir notificações</button>
          )}
          {pushState === 'ativo' && <p className="text-sm text-ok">Ativadas neste aparelho.</p>}
          {msg && <p className="text-sm text-muted">{msg}</p>}
        </section>

        {KINDS.map((k) => {
          const row = rows.find((r) => r.kind === k.kind);
          const enabled = row?.enabled ?? false;
          const time = row?.time_of_day ?? k.defaultTime ?? '';
          return (
            <section key={k.kind} className="card space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-semibold">{k.label}</p>
                  <p className="text-xs text-muted">{k.hint}</p>
                </div>
                <button
                  role="switch"
                  aria-checked={enabled}
                  aria-label={`Ligar ${k.label}`}
                  onClick={() => update(k.kind, { enabled: !enabled })}
                  className={`relative h-8 w-14 shrink-0 rounded-full transition ${enabled ? 'bg-accent' : 'bg-line'}`}
                >
                  <span className={`absolute top-1 h-6 w-6 rounded-full bg-white transition ${enabled ? 'left-7' : 'left-1'}`} />
                </button>
              </div>
              {k.defaultTime && (
                <div>
                  <label className="label" htmlFor={`time-${k.kind}`}>Horário</label>
                  <input
                    id={`time-${k.kind}`}
                    type="time"
                    className="field"
                    value={time}
                    onChange={(e) => update(k.kind, { time_of_day: e.target.value || null })}
                  />
                </div>
              )}
            </section>
          );
        })}
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </>
  );
}
