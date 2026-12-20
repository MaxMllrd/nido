-- Parley vit dans le projet Supabase partagé « Mes ateliers » (xekskwmyyafnjuumunqc), tables préfixées parley_ :
-- même compte que dIAy et Auto dIAg. Le profil Parley est créé par l'appli au premier passage.
-- Profils
create table public.parley_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Joueur',
  target_lang text not null default 'en-US',
  cefr_level text check (cefr_level in ('A1','A2','B1','B2','C1','C2')),
  xp integer not null default 0,
  streak_current integer not null default 0,
  streak_best integer not null default 0,
  last_active_date date,
  created_at timestamptz not null default now()
);


-- Scénarios (bibliothèque)
create table public.parley_scenarios (
  id uuid primary key default gen_random_uuid(),
  game_type text not null check (game_type in ('interrogation','survival')),
  domain_group text not null check (domain_group in ('daily','supply_chain','creative')),
  domain text not null,
  level_min text not null default 'A2',
  level_max text not null default 'C2',
  title text not null,
  pitch_fr text not null,
  data jsonb not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Parties
create table public.parley_games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_type text not null check (game_type in ('interrogation','saboteur','survival')),
  level text not null,
  domains text[] not null default '{}',
  scenario_id uuid references public.parley_scenarios(id) on delete set null,
  scenario jsonb,
  status text not null default 'active' check (status in ('active','finished','abandoned')),
  messages jsonb not null default '[]',
  state jsonb not null default '{}',
  review jsonb,
  score integer,
  xp_earned integer not null default 0,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index parley_games_user_idx on public.parley_games(user_id, started_at desc);

-- Lexique perso + révision espacée (SM-2 simplifié)
create table public.parley_lexicon (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  term text not null,
  translation_fr text not null,
  example text,
  domain text,
  source_game_id uuid references public.parley_games(id) on delete set null,
  ease real not null default 2.5,
  interval_days integer not null default 0,
  reps integer not null default 0,
  lapses integer not null default 0,
  due_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, term)
);
create index parley_lexicon_due_idx on public.parley_lexicon(user_id, due_at);

-- Progression par compétence et domaine
create table public.parley_skill_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  skill text not null check (skill in ('vocabulary','grammar','comprehension','expression')),
  domain_group text not null default 'all',
  score real not null default 50,
  samples integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, skill, domain_group)
);

-- Tests de positionnement
create table public.parley_placement_tests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  answers jsonb not null,
  writing jsonb,
  result_level text not null,
  created_at timestamptz not null default now()
);

-- RLS
alter table public.parley_profiles enable row level security;
alter table public.parley_scenarios enable row level security;
alter table public.parley_games enable row level security;
alter table public.parley_lexicon enable row level security;
alter table public.parley_skill_progress enable row level security;
alter table public.parley_placement_tests enable row level security;

create policy "parley profiles read" on public.parley_profiles for select to authenticated using (true);
create policy "parley profiles insert own" on public.parley_profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "parley profiles update own" on public.parley_profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "parley scenarios read" on public.parley_scenarios for select to authenticated using (true);
create policy "parley scenarios insert" on public.parley_scenarios for insert to authenticated with check ((select auth.uid()) = created_by);
create policy "parley scenarios update own" on public.parley_scenarios for update to authenticated using ((select auth.uid()) = created_by);
create policy "parley scenarios delete own" on public.parley_scenarios for delete to authenticated using ((select auth.uid()) = created_by);
create policy "parley games own" on public.parley_games for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "parley lexicon own" on public.parley_lexicon for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "parley skills read" on public.parley_skill_progress for select to authenticated using (true);
create policy "parley skills insert own" on public.parley_skill_progress for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "parley skills update own" on public.parley_skill_progress for update to authenticated using ((select auth.uid()) = user_id);
create policy "parley placement own" on public.parley_placement_tests for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Fin de partie : XP + série
create or replace function public.parley_award_game(p_xp integer, p_today date)
returns public.parley_profiles language plpgsql security invoker set search_path = '' as $$
declare p public.parley_profiles;
begin
  select * into p from public.parley_profiles where id = auth.uid();
  if p.last_active_date = p_today then null;
  elsif p.last_active_date = p_today - 1 then p.streak_current := p.streak_current + 1;
  else p.streak_current := 1;
  end if;
  update public.parley_profiles set
    xp = xp + greatest(0, least(p_xp, 500)),
    streak_current = p.streak_current,
    streak_best = greatest(streak_best, p.streak_current),
    last_active_date = p_today
  where id = auth.uid()
  returning * into p;
  return p;
end; $$;

revoke execute on function public.parley_award_game(integer, date) from public, anon;
grant execute on function public.parley_award_game(integer, date) to authenticated;

-- Clé Gemini dans Vault (nom parley_gemini_api_key), lisible uniquement par service_role :
-- select vault.create_secret('<clé>', 'parley_gemini_api_key');
create or replace function public.parley_get_gemini_key() returns text
language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'parley_gemini_api_key' limit 1;
$$;
revoke all on function public.parley_get_gemini_key() from public, anon, authenticated;
grant execute on function public.parley_get_gemini_key() to service_role;
