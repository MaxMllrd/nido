-- Profils
create table public.profiles (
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

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1)));
  return new;
end; $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Scénarios (bibliothèque)
create table public.scenarios (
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
create table public.games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_type text not null check (game_type in ('interrogation','saboteur','survival')),
  level text not null,
  domains text[] not null default '{}',
  scenario_id uuid references public.scenarios(id) on delete set null,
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
create index games_user_idx on public.games(user_id, started_at desc);

-- Lexique perso + révision espacée (SM-2 simplifié)
create table public.lexicon (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  term text not null,
  translation_fr text not null,
  example text,
  domain text,
  source_game_id uuid references public.games(id) on delete set null,
  ease real not null default 2.5,
  interval_days integer not null default 0,
  reps integer not null default 0,
  lapses integer not null default 0,
  due_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, term)
);
create index lexicon_due_idx on public.lexicon(user_id, due_at);

-- Progression par compétence et domaine
create table public.skill_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  skill text not null check (skill in ('vocabulary','grammar','comprehension','expression')),
  domain_group text not null default 'all',
  score real not null default 50,
  samples integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, skill, domain_group)
);

-- Tests de positionnement
create table public.placement_tests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  answers jsonb not null,
  writing jsonb,
  result_level text not null,
  created_at timestamptz not null default now()
);

-- RLS
alter table public.profiles enable row level security;
alter table public.scenarios enable row level security;
alter table public.games enable row level security;
alter table public.lexicon enable row level security;
alter table public.skill_progress enable row level security;
alter table public.placement_tests enable row level security;

create policy "profiles read" on public.profiles for select to authenticated using (true);
create policy "profiles update own" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "scenarios read" on public.scenarios for select to authenticated using (true);
create policy "scenarios insert" on public.scenarios for insert to authenticated with check ((select auth.uid()) = created_by);
create policy "scenarios update own" on public.scenarios for update to authenticated using ((select auth.uid()) = created_by);
create policy "scenarios delete own" on public.scenarios for delete to authenticated using ((select auth.uid()) = created_by);
create policy "games own" on public.games for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "lexicon own" on public.lexicon for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "skills read" on public.skill_progress for select to authenticated using (true);
create policy "skills write own" on public.skill_progress for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "skills update own" on public.skill_progress for update to authenticated using ((select auth.uid()) = user_id);
create policy "placement own" on public.placement_tests for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Fin de partie : XP + série
create or replace function public.award_game(p_xp integer, p_today date)
returns public.profiles language plpgsql security invoker set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.last_active_date = p_today then null;
  elsif p.last_active_date = p_today - 1 then p.streak_current := p.streak_current + 1;
  else p.streak_current := 1;
  end if;
  update public.profiles set
    xp = xp + greatest(0, least(p_xp, 500)),
    streak_current = p.streak_current,
    streak_best = greatest(streak_best, p.streak_current),
    last_active_date = p_today
  where id = auth.uid()
  returning * into p;
  return p;
end; $$;
