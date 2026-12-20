-- Agendador: pg_cron chama as Edge Functions a cada 15 min (lembretes) e no domingo (análise semanal).
-- O segredo compartilhado fica no Vault do Supabase, nunca no código.

-- Segredo do agendador (gerado uma vez). Trocar: select vault.update_secret(...)
-- O valor do segredo NÃO fica no repositório: ele foi criado direto no Vault.
select vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text, 'cron_secret')
where not exists (select 1 from vault.decrypted_secrets where name = 'cron_secret');

-- Checagem usada pelas Edge Functions (service role) para validar o cabeçalho do cron.
create or replace function public.check_cron_secret(p text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets where name = 'cron_secret' and decrypted_secret = p
  );
$$;

revoke all on function public.check_cron_secret(text) from public, anon, authenticated;
grant execute on function public.check_cron_secret(text) to service_role;

-- Tabela de push: remove assinaturas expiradas quando o navegador reporta erro 410/404.
-- (tratado na Edge Function; aqui só garantimos o índice do usuário)
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- Jobs do pg_cron
select cron.schedule(
  'send-reminders',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://fxezhwqlmgnqkdlacith.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);

-- Domingo 21:00 de Brasília = segunda 00:00 UTC
select cron.schedule(
  'weekly-review',
  '0 0 * * 1',
  $$
  select net.http_post(
    url := 'https://fxezhwqlmgnqkdlacith.supabase.co/functions/v1/weekly-review',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
