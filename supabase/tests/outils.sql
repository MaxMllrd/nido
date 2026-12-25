-- Petits outils de test : se mettre dans la peau d'un utilisateur, vérifier un résultat.
create schema test;
grant usage on schema test to anon, authenticated;

create table test.personnes (nom text primary key, id uuid not null unique);
grant select on test.personnes to anon, authenticated;

create function test.id(p_nom text) returns uuid language sql stable as $$ select id from test.personnes where nom = p_nom $$;

-- Agit comme un utilisateur connecté (ou anonyme si p_nom est null), jusqu'à « reset role ».
-- p_aal : 'aal1' (défaut) = connecté, porte de Nido passée ; 'aal2' = idem, session validée par la
-- double authentification ; 'ferme' = connecté avec le mot de passe seul, porte fermée ;
-- 'garder' = connecté sans toucher à l'état de la porte (mis en place par le test).
create function test.session(p_nom text) returns uuid language sql immutable as $$ select md5('session:' || p_nom)::uuid $$;
create function test.en_tant_que(p_nom text, p_aal text default 'aal1') returns void language plpgsql as $$
declare v_session uuid := test.session(coalesce(p_nom, ''));
begin
  reset role;
  if p_nom is not null and to_regclass('public.nido_porte') is not null
     and exists (select 1 from auth.users where id = test.id(p_nom)) then
    insert into auth.sessions (id, user_id) values (v_session, test.id(p_nom)) on conflict do nothing;
  end if;
  if p_nom is not null and p_aal <> 'garder' and to_regclass('public.nido_porte') is not null
     and exists (select 1 from auth.users where id = test.id(p_nom)) then
    delete from public.nido_porte where session_id = v_session;
    if p_aal <> 'ferme' then
      insert into public.nido_porte (session_id, user_id, methode, ouverte_jusqua)
      values (v_session, test.id(p_nom), 'code', now() + interval '1 hour');
    end if;
  end if;
  perform set_config('request.jwt.claim.sub', coalesce(test.id(p_nom)::text, ''), false);
  perform set_config('request.jwt.claims', case when p_nom is null then '{"role":"anon"}'
    else jsonb_build_object('sub', test.id(p_nom), 'role', 'authenticated', 'session_id', v_session,
      'aal', case when p_aal in ('ferme', 'garder') then 'aal1' else p_aal end, 'email', p_nom || '@exemple.test')::text end, false);
  perform set_config('role', case when p_nom is null then 'anon' else 'authenticated' end, false);
end $$;

create function test.egal(p_obtenu anyelement, p_attendu anyelement, p_quoi text) returns void language plpgsql as $$
begin
  if p_obtenu is distinct from p_attendu then
    raise exception 'ÉCHEC : % (obtenu %, attendu %)', p_quoi, p_obtenu, p_attendu;
  end if;
  raise notice 'ok : %', p_quoi;
end $$;

-- La requête doit être refusée (erreur de droits, policy ou exception métier).
create function test.refuse(p_sql text, p_quoi text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'ok : % (refusé : %)', p_quoi, sqlerrm;
    return;
  end;
  raise exception 'ÉCHEC : % (la requête est passée)', p_quoi;
end $$;

-- Nombre de lignes touchées par une modification (0 attendu quand RLS cache la ligne).
create function test.lignes(p_sql text) returns int language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on all functions in schema test to anon, authenticated;
