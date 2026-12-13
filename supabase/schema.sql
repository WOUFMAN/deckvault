-- DeckVault : base de données Supabase
-- À coller une seule fois dans Supabase > SQL Editor > New query, puis « Run ».

-- Une seule table de documents JSON, rangés par chemin :
--   u/<id utilisateur>                  profil
--   u/<id>/coll/<jeu>-<extension>       cartes d'une extension
--   u/<id>/wish/<jeu>                   wishlist
--   u/<id>/decks/<id>  u/<id>/tours/<id>  u/<id>/hist/<année>  u/<id>/meta/<nom>
--   trades/<id>   groups/<id>           données partagées entre joueurs
create table if not exists public.docs (
  path        text primary key,
  coll        text not null,
  id          text not null,
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);
create index if not exists docs_coll_idx on public.docs (coll);
create index if not exists docs_data_idx on public.docs using gin (data jsonb_path_ops);

alter table public.docs enable row level security;

-- Accès à l'API (les nouveaux projets Supabase n'exposent plus les tables automatiquement).
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on public.docs to authenticated;
grant all on public.docs to service_role;
revoke all on public.docs from anon;
alter table public.docs replica identity full;

-- Lecture : tout joueur connecté (c'est ce qui permet de voir les collections des amis).
drop policy if exists "lecture connectés" on public.docs;
create policy "lecture connectés" on public.docs for select to authenticated using (true);

-- Écriture de ses propres données : uniquement sous u/<son id>.
drop policy if exists "mes données" on public.docs;
create policy "mes données" on public.docs for all to authenticated
  using (owner = auth.uid() and (path = 'u/' || auth.uid()::text or path like 'u/' || auth.uid()::text || '/%'))
  with check (owner = auth.uid() and (path = 'u/' || auth.uid()::text or path like 'u/' || auth.uid()::text || '/%'));

-- Données partagées (échanges, groupes) : création et mise à jour par tout joueur connecté
-- (l'appli vérifie qui fait quoi), suppression par leur créateur.
drop policy if exists "partagé : créer" on public.docs;
create policy "partagé : créer" on public.docs for insert to authenticated
  with check (owner = auth.uid() and split_part(path, '/', 1) in ('trades', 'groups'));
drop policy if exists "partagé : modifier" on public.docs;
create policy "partagé : modifier" on public.docs for update to authenticated
  using (split_part(path, '/', 1) in ('trades', 'groups'))
  with check (split_part(path, '/', 1) in ('trades', 'groups'));
drop policy if exists "partagé : supprimer" on public.docs;
create policy "partagé : supprimer" on public.docs for delete to authenticated
  using (owner = auth.uid() and split_part(path, '/', 1) in ('trades', 'groups'));

-- Le propriétaire d'origine d'un document partagé ne change jamais lors d'une mise à jour.
create or replace function public.keep_owner() returns trigger language plpgsql as $$
begin new.owner := old.owner; return new; end $$;
drop trigger if exists docs_keep_owner on public.docs;
create trigger docs_keep_owner before update on public.docs for each row execute function public.keep_owner();

-- Réglages privés du serveur (clés des notifications push) : invisibles pour les joueurs.
create table if not exists public.app_secrets (id text primary key, data jsonb not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
grant all on public.app_secrets to service_role;

-- Temps réel (mises à jour instantanées entre amis et entre appareils).
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;
