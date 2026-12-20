-- Resumo do campeonato da família: todo domingo 21:00 de Brasília (= segunda 00:00 UTC).
select cron.schedule(
  'group-summary',
  '0 0 * * 1',
  $$
  select net.http_post(
    url := 'https://fxezhwqlmgnqkdlacith.supabase.co/functions/v1/group-summary',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
