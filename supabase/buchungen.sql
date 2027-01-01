-- Tabelle für einzelne Buchungen (seit v5.0.1). Einmal im Supabase-Projekt ausführen, app_data bleibt unberührt.
-- Zugriff: Jedes angemeldete Konto sieht und ändert nur seine eigenen Zeilen, ohne Anmeldung geht nichts.
begin;

create sequence public.buchungen_rev_seq;

create table public.buchungen (
  user_id    uuid    not null references auth.users (id) on delete cascade,
  id         text    not null check (id ~ '^b[A-Za-z0-9_-]{1,63}$'),
  daten      jsonb   not null default '{}'::jsonb check (jsonb_typeof(daten) = 'object' and octet_length(daten::text) <= 20000),
  zeiten     jsonb   not null default '{}'::jsonb check (jsonb_typeof(zeiten) = 'object' and octet_length(zeiten::text) <= 20000),  -- Änderungszeit je Feld
  geloescht  boolean not null default false,
  geaendert  bigint  not null,             -- letzte Handlung auf dem Gerät (ms), auch Löschen
  basis      bigint  not null default 0,   -- rev, auf der die Änderung des Geräts beruht (0 = neue Buchung)
  rev        bigint  not null default 0,   -- fortlaufend, vergibt nur die Datenbank
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index buchungen_user_rev on public.buchungen (user_id, rev);

-- Vergibt rev. Eine Änderung auf veralteter Grundlage wird ausgelassen (die Zeile fehlt dann in der Antwort),
-- das Gerät holt den neuen Stand, führt zusammen und versucht es erneut.
create function public.buchungen_stempeln() returns trigger
language plpgsql set search_path to '' as $$
begin
  -- Schreibzugriffe eines Kontos nacheinander: Sonst könnte eine kleinere rev nach einer größeren sichtbar und beim Abholen übersehen werden
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 501));
  if tg_op = 'UPDATE' and new.basis is distinct from old.rev then return null; end if;
  new.rev := pg_catalog.nextval('public.buchungen_rev_seq');
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
create trigger buchungen_stempeln before insert or update on public.buchungen
  for each row execute function public.buchungen_stempeln();

alter table public.buchungen enable row level security;
revoke all on table public.buchungen from public, anon, authenticated;
revoke all on sequence public.buchungen_rev_seq from public, anon, authenticated;
revoke all on function public.buchungen_stempeln() from public, anon, authenticated;
-- Kein Löschrecht: Gelöschte Buchungen bleiben als leere Zeile (geloescht = true), damit andere Geräte davon erfahren
grant select, insert, update on table public.buchungen to authenticated;
grant usage on sequence public.buchungen_rev_seq to authenticated;

create policy buchungen_select_own on public.buchungen for select to authenticated using ((select auth.uid()) = user_id);
create policy buchungen_insert_own on public.buchungen for insert to authenticated with check ((select auth.uid()) = user_id);
create policy buchungen_update_own on public.buchungen for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

commit;
