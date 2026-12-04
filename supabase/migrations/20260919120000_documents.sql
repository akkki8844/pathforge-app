-- Pathforge Documents: the student's own drive, inside Pathforge.
--
-- One table holds the whole tree. A row is a folder, a document written here,
-- or a file uploaded here, and `parent_id` points at the folder it sits in
-- (null = the root). Keeping all three in one table is what makes a listing a
-- single query and a rename, a star or a move the same statement whatever the
-- row happens to be.
--
-- This has nothing to do with the Google Docs connector. That connector reads
-- documents that live in Google's account; these rows live here, and the
-- bytes of an uploaded file live in the `user-documents` bucket under the
-- owner's uid.

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  parent_id uuid references public.documents(id) on delete cascade,
  kind text not null default 'doc',
  title text not null,
  -- Markdown, for a `doc`. Rendered with the same react-markdown + remark-gfm
  -- the rest of the product reads with, so a document looks the same wherever
  -- it is shown.
  content text,
  -- Storage object path, for a `file`: always `<user_id>/<uuid>-<name>`, which
  -- is what the bucket's policies match on.
  file_path text,
  file_size bigint,
  mime_type text,
  starred boolean not null default false,
  -- Drive-like trash: a deleted row stops appearing in listings but is still
  -- recoverable until it is purged. Null means it is live.
  trashed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint documents_kind_check check (kind in ('folder', 'doc', 'file')),
  constraint documents_title_not_blank check (length(btrim(title)) > 0),
  -- Each kind carries only the columns that mean anything for it, so a folder
  -- cannot quietly hold a body and a file cannot exist without its bytes.
  constraint documents_shape_check check (
    case kind
      when 'folder' then content is null and file_path is null and file_size is null and mime_type is null
      when 'doc'    then file_path is null and file_size is null and mime_type is null
      when 'file'   then content is null and file_path is not null
    end
  )
);

-- A listing is always "this user's live children of one folder".
create index if not exists documents_user_parent_idx
  on public.documents (user_id, parent_id)
  where trashed_at is null;

-- The dashboard tile and the Recent view read the other way round.
create index if not exists documents_user_updated_idx
  on public.documents (user_id, updated_at desc)
  where trashed_at is null;

create index if not exists documents_user_trashed_idx
  on public.documents (user_id, trashed_at)
  where trashed_at is not null;

drop trigger if exists documents_set_updated_at on public.documents;
create trigger documents_set_updated_at
  before update on public.documents
  for each row execute function public.update_updated_at_column();

-- A parent has to be one of this user's folders, and no row may end up inside
-- itself. Postgres will not check either with a foreign key alone: the key
-- permits a document as a parent, permits another user's folder, and permits a
-- cycle built one move at a time.
create or replace function public.documents_check_parent()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  ancestor uuid;
  hops int := 0;
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'A folder cannot contain itself';
  end if;

  perform 1
  from public.documents d
  where d.id = new.parent_id
    and d.user_id = new.user_id
    and d.kind = 'folder';

  if not found then
    raise exception 'A document can only sit in a folder you own';
  end if;

  -- Walk up from the new parent. Meeting this row means the move would close a
  -- loop and orphan everything on it.
  ancestor := new.parent_id;
  while ancestor is not null loop
    hops := hops + 1;
    if ancestor = new.id then
      raise exception 'That move would put a folder inside itself';
    end if;
    if hops > 256 then
      raise exception 'Folder nesting is too deep';
    end if;
    select d.parent_id into ancestor from public.documents d where d.id = ancestor;
  end loop;

  return new;
end;
$$;

drop trigger if exists documents_parent_guard on public.documents;
create trigger documents_parent_guard
  before insert or update of parent_id, user_id on public.documents
  for each row execute function public.documents_check_parent();

alter table public.documents enable row level security;

drop policy if exists documents_select_own on public.documents;
create policy documents_select_own on public.documents
  for select using (auth.uid() = user_id);

drop policy if exists documents_insert_own on public.documents;
create policy documents_insert_own on public.documents
  for insert with check (auth.uid() = user_id);

drop policy if exists documents_update_own on public.documents;
create policy documents_update_own on public.documents
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists documents_delete_own on public.documents;
create policy documents_delete_own on public.documents
  for delete using (auth.uid() = user_id);

-- Uploaded bytes. Private, 25MB a file, addressed `<user_id>/<name>` so the
-- policies below can match the owner off the first path segment — the same
-- shape every other private bucket in this project uses.
insert into storage.buckets (id, name, public, file_size_limit)
values ('user-documents', 'user-documents', false, 26214400)
on conflict (id) do nothing;

drop policy if exists user_documents_owner_read on storage.objects;
create policy user_documents_owner_read on storage.objects
  for select using (
    bucket_id = 'user-documents' and (auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists user_documents_owner_insert on storage.objects;
create policy user_documents_owner_insert on storage.objects
  for insert with check (
    bucket_id = 'user-documents' and (auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists user_documents_owner_update on storage.objects;
create policy user_documents_owner_update on storage.objects
  for update using (
    bucket_id = 'user-documents' and (auth.uid())::text = (storage.foldername(name))[1]
  ) with check (
    bucket_id = 'user-documents' and (auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists user_documents_owner_delete on storage.objects;
create policy user_documents_owner_delete on storage.objects
  for delete using (
    bucket_id = 'user-documents' and (auth.uid())::text = (storage.foldername(name))[1]
  );
