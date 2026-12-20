// Edge Function: envia lembretes Web Push nos horários configurados (fuso America/Sao_Paulo).
// Chamada pelo pg_cron a cada 15 minutos. Só aceita chamadas com o segredo do agendador.
import webpush from 'npm:web-push@3.6.7';
import { isCronCall, json, serviceClient } from '../_shared/auth.ts';

const TZ = 'America/Sao_Paulo';
const WINDOW_MIN = 15; // o cron roda a cada 15 min: cada horário dispara uma vez

interface Now {
  date: string;
  minutes: number; // minutos desde 00:00 em Brasília
  hour: number;
}

function nowSP(): Now {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  );
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: hour * 60 + minute,
    hour,
  };
}

/** true se o horário "HH:MM" caiu na janela atual (últimos 15 minutos). */
function dueNow(hhmm: string | null, now: Now): boolean {
  if (!hhmm) return false;
  const [h, m] = hhmm.slice(0, 5).split(':').map(Number);
  const t = h * 60 + m;
  return t <= now.minutes && t > now.minutes - WINDOW_MIN;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);
  if (!(await isCronCall(req))) return json({ error: 'Não autorizado.' }, 401);

  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  const subject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:treinou@example.com';
  if (!publicKey || !privateKey) return json({ error: 'Chaves VAPID não configuradas.' }, 500);
  webpush.setVapidDetails(subject, publicKey, privateKey);

  const db = serviceClient();
  const now = nowSP();
  const { data: settings, error } = await db.from('reminder_settings').select('user_id, kind, enabled, time_of_day').eq('enabled', true);
  if (error) return json({ error: error.message }, 500);

  const byUser = new Map<string, typeof settings>();
  for (const s of settings ?? []) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);

  let sent = 0;
  let removed = 0;

  for (const [userId, rows] of byUser) {
    const messages: { title: string; body: string; url: string }[] = [];

    for (const s of rows) {
      if (s.kind === 'checkin') {
        const at = (s.time_of_day as string | null) ?? '07:30';
        if (dueNow(at, now)) {
          const { data } = await db.from('daily_checkins').select('id').eq('user_id', userId).eq('checkin_date', now.date).maybeSingle();
          if (!data) messages.push({ title: 'Check-in da manhã', body: 'Como você dormiu? Leva 20 segundos.', url: '/' });
        }
      }

      if (s.kind === 'refeicoes') {
        const times = [(s.time_of_day as string | null) ?? '12:30', '20:00'];
        if (times.some((t) => dueNow(t, now))) {
          messages.push({ title: 'Foto da refeição', body: 'Registre o que comeu: leva 3 toques.', url: '/comida' });
        }
      }

      if (s.kind === 'suplementos') {
        const { data: supps } = await db.from('supplements').select('id, name, remind_at').eq('user_id', userId).eq('active', true);
        const due = (supps ?? []).filter((x) => dueNow(x.remind_at, now));
        if (due.length) {
          const { data: taken } = await db.from('supplement_logs').select('supplement_id').eq('user_id', userId).eq('taken_on', now.date);
          const takenIds = new Set((taken ?? []).map((t) => t.supplement_id));
          const pending = due.filter((x) => !takenIds.has(x.id));
          if (pending.length) {
            messages.push({ title: 'Suplementos', body: pending.map((p) => p.name).join(', '), url: '/comida' });
          }
        }
      }

      if (s.kind === 'agua') {
        // a cada 2 horas, entre 9h e 21h (horários ímpares: 9, 11, … 21)
        const isSlot = now.hour >= 9 && now.hour <= 21 && now.hour % 2 === 1 && now.minutes % 60 < WINDOW_MIN;
        if (isSlot) {
          const { data: target } = await db.from('nutrition_targets').select('water_ml').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).maybeSingle();
          const goal = target?.water_ml ?? 3000;
          const fraction = Math.min(1, Math.max(0, (now.hour - 8) / 14));
          const { data: w } = await db.from('water_logs').select('amount_ml').eq('user_id', userId).gte('logged_at', `${now.date}T00:00:00-03:00`);
          const total = (w ?? []).reduce((a, r) => a + r.amount_ml, 0);
          if (total < goal * fraction * 0.8) {
            messages.push({ title: 'Água', body: `Você está em ${total} ml de ${goal} ml. Beba um copo agora.`, url: '/comida' });
          }
        }
      }
    }

    if (messages.length === 0) continue;

    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId);
    for (const sub of subs ?? []) {
      for (const m of messages) {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify(m),
          );
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) {
            await db.from('push_subscriptions').delete().eq('id', sub.id);
            removed++;
            break;
          }
        }
      }
    }
  }

  return json({ ok: true, sent, removed, at: `${now.date} ${Math.floor(now.minutes / 60)}:${String(now.minutes % 60).padStart(2, '0')}` });
});
