-- Petite fonction appelée chaque jour par GitHub (.github/workflows/keepalive.yml)
-- pour que le projet Supabase gratuit ne se mette pas en pause.
create or replace function diay.ping() returns text
  language sql stable security definer set search_path = ''
  as $$ select 'ok'::text $$;
revoke all on function diay.ping() from public;
grant execute on function diay.ping() to anon, authenticated;
