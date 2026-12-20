-- La clé Gemini est stockée dans Supabase Vault (nom : gemini_api_key), lisible uniquement par service_role.
-- Pour la (re)définir : select vault.create_secret('<clé>', 'gemini_api_key');
create schema if not exists private;
create or replace function private.get_gemini_key() returns text
language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'gemini_api_key' limit 1;
$$;
revoke all on function private.get_gemini_key() from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.get_gemini_key() to service_role;
create or replace function public.get_gemini_key() returns text
language sql security definer set search_path = '' as $$ select private.get_gemini_key(); $$;
revoke all on function public.get_gemini_key() from public, anon, authenticated;
grant execute on function public.get_gemini_key() to service_role;
