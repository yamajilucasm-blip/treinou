// Edge Function: resumo do campeonato da família, enviado por Web Push (todo domingo, pelo pg_cron).
// Só aceita chamadas com o segredo do agendador. Manda o placar de cada grupo com período em andamento.
import webpush from 'npm:web-push@3.6.7';
import { isCronCall, json, serviceClient } from '../_shared/auth.ts';

const TZ = 'America/Sao_Paulo';

function todaySP(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(new Date());
}

interface BoardRow {
  member_id: string;
  member_name: string;
  total_points: number;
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
  const today = todaySP();

  const { data: groups, error } = await db
    .from('groups')
    .select('id, name')
    .lte('period_start', today)
    .gte('period_end', today);
  if (error) return json({ error: error.message }, 500);

  let groupsSent = 0;
  let pushes = 0;
  let removed = 0;

  for (const g of groups ?? []) {
    const { data: rows, error: boardErr } = await db.rpc('group_leaderboard', { p_group: g.id });
    if (boardErr) continue;
    const board = (rows ?? []) as BoardRow[];
    if (board.length === 0) continue;

    const top = board.slice(0, 3).map((r, i) => `${i + 1}º ${r.member_name} ${r.total_points} pts`).join(' · ');
    const message = { title: `Campeonato: ${g.name}`, body: top, url: '/mais/campeonato' };

    const memberIds = board.map((r) => r.member_id);
    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', memberIds);
    for (const sub of subs ?? []) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(message),
        );
        pushes++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          await db.from('push_subscriptions').delete().eq('id', sub.id);
          removed++;
        }
      }
    }
    groupsSent++;
  }

  return json({ ok: true, today, groupsSent, pushes, removed });
});
