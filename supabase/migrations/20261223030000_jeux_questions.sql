-- Nido Jeux : les questions de quiz écrites par le duo.
--   * chaque question appartient à un salon ; les deux personnes la voient, seul son auteur peut la retirer ;
--   * l'API ne fait que lire : ajout et retrait passent par des fonctions security definer ;
--   * les réponses données pendant une partie ne sont toujours enregistrées nulle part.
-- À appliquer APRÈS 20261222200000_jeux_echecs.

-- user_id = l'auteur.
create table public.jeux_questions (
  id uuid primary key default gen_random_uuid(),
  salon uuid not null references public.jeux_salons (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  question text not null check (char_length(question) between 3 and 160),
  reponses text[] not null check (cardinality(reponses) between 2 and 4),
  cree_le timestamptz not null default now()
);
create index jeux_questions_salon on public.jeux_questions (salon, cree_le);
create index jeux_questions_user on public.jeux_questions (user_id);

alter table public.jeux_questions enable row level security;
revoke all on public.jeux_questions from anon, authenticated;
grant select on public.jeux_questions to authenticated;
create policy "questions de mes salons" on public.jeux_questions for select to authenticated
  using ((select public.jeux_acces(salon)));

create or replace function public.jeux_questions_lire(p_salon uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.jeux_acces(p_salon) then raise exception 'salon introuvable'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'q', question, 'r', to_jsonb(reponses), 'mienne', user_id = auth.uid()) order by cree_le desc)
                   from public.jeux_questions where salon = p_salon), '[]'::jsonb);
end $$;

create or replace function public.jeux_question_ajouter(p_salon uuid, p_question text, p_reponses text[]) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare q text := btrim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g')); r text[]; n uuid;
begin
  if not public.jeux_acces(p_salon) then raise exception 'salon introuvable'; end if;
  if char_length(q) not between 3 and 160 then raise exception 'la question doit faire entre 3 et 160 caractères'; end if;
  select array_agg(btrim(x) order by i) into r from unnest(p_reponses) with ordinality u(x, i) where btrim(x) <> '';
  if coalesce(cardinality(r), 0) not between 2 and 4 then raise exception 'il faut entre 2 et 4 réponses'; end if;
  if exists (select 1 from unnest(r) x where char_length(x) > 60) then raise exception 'une réponse fait 60 caractères au plus'; end if;
  if (select count(distinct lower(x)) from unnest(r) x) < cardinality(r) then raise exception 'deux réponses sont identiques'; end if;
  -- Un ajout à la fois par salon : la limite tient même si les deux écrivent en même temps.
  perform 1 from public.jeux_salons where id = p_salon for update;
  if (select count(*) from public.jeux_questions where salon = p_salon) >= 200 then raise exception 'vous avez déjà 200 questions : retirez-en avant d''en ajouter'; end if;
  insert into public.jeux_questions (salon, user_id, question, reponses) values (p_salon, auth.uid(), q, r) returning id into n;
  return n;
end $$;

create or replace function public.jeux_question_retirer(p_id uuid) returns boolean
  language plpgsql security definer set search_path = '' as $$
begin
  delete from public.jeux_questions where id = p_id and user_id = auth.uid();
  return found;
end $$;

do $$ declare f text; begin
  foreach f in array array['jeux_questions_lire(uuid)', 'jeux_question_ajouter(uuid, text, text[])', 'jeux_question_retirer(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Direct : la question de l'autre apparaît tout de suite.
do $$ begin
  alter publication supabase_realtime add table public.jeux_questions;
exception when duplicate_object then null; end $$;

-- Portails et Fil Rouge ont maintenant dix niveaux ; leur trophée se gagne toujours avec six.
update public.social_trophees set description = 'Finir six niveaux de Portails.' where code = 'jeux_portails';
update public.social_trophees set description = 'Finir six niveaux de Fil Rouge.' where code = 'jeux_fil';
