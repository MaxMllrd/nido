-- Appli privée à 2 utilisateurs : e-mail confirmé automatiquement (le lien de confirmation s'ouvrirait hors de l'appli iPhone)
create or replace function public.auto_confirm_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is null then new.email_confirmed_at := now(); end if;
  return new;
end; $$;
create trigger auto_confirm_user before insert on auth.users
for each row execute function public.auto_confirm_user();
