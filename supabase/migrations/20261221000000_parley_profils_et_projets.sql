-- Parley : un profil (nom, niveau, XP, série) n'est plus lisible par tous les inscrits,
-- seulement par son titulaire et les membres de ses groupes Nido (core_meme_groupe).
-- Le classement « Le duo » fonctionne dès que les deux joueurs sont dans un même groupe.
drop policy if exists "parley profiles read" on public.parley_profiles;
create policy "parley profiles read" on public.parley_profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.core_meme_groupe(id)));

-- dIAy : l'identifiant d'un projet n'est unique que par utilisateur (clé primaire user_id, id).
-- « À qui est ce projet ? » se pose donc toujours pour l'appelant : est-ce un de SES projets ?
create or replace function public.core_proprietaire_ressource(p_type text, p_id text) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
begin
  case p_type
    when 'diay_projet' then
      return (select user_id from diay.projects where id = p_id and user_id = (select auth.uid()) and not deleted);
    when 'document' then
      if p_id !~ '^[0-9a-f-]{36}$' then return null; end if;
      return (select proprietaire from public.core_documents where id = p_id::uuid and supprime_le is null);
    else return null;
  end case;
end $$;
revoke all on function public.core_proprietaire_ressource(text, text) from public, anon, authenticated;

-- dIAy : un projet partagé (core_partager('diay_projet', …)) devient lisible par le groupe, en lecture seule.
-- L'appli ne le recopie jamais dans le compte du lecteur (la synchro ne lit que ses propres projets).
drop policy if exists "projets partages lisibles" on diay.projects;
create policy "projets partages lisibles" on diay.projects for select to authenticated
  using (not deleted and user_id <> (select auth.uid()) and public.core_peut('diay_projet', id, user_id));
