-- AlfaSaku backend MVP: akun, teman, request patungan.
-- Jalankan di Supabase SQL Editor pada project khusus AlfaSaku.
-- Data transaksi tetap lokal; server hanya menyimpan akun/profil/teman/request.

create extension if not exists citext;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username citext unique,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (
    username is null or username::text ~ '^[a-z0-9_]{3,24}$'
  )
);

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_not_self check (requester_id <> addressee_id),
  constraint friendships_unique_pair unique (requester_id, addressee_id)
);

create table if not exists public.splits (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  total bigint not null check (total > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.split_participants (
  split_id uuid not null references public.splits(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  share bigint not null check (share >= 0),
  status text not null default 'pending' check (status in ('pending','paid','declined')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (split_id, user_id)
);

create index if not exists friendships_addressee_status_idx
  on public.friendships(addressee_id, status);
create index if not exists friendships_requester_status_idx
  on public.friendships(requester_id, status);
create index if not exists splits_creator_created_idx
  on public.splits(creator_id, created_at desc);
create index if not exists split_participants_user_status_idx
  on public.split_participants(user_id, status);

alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.splits enable row level security;
alter table public.split_participants enable row level security;

-- Tabel baru di public tidak otomatis dapat akses Data API: grant eksplisit.
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.friendships to authenticated;
grant select, insert, update, delete on public.splits to authenticated;
grant select, insert, update, delete on public.split_participants to authenticated;
grant all on public.profiles, public.friendships, public.splits, public.split_participants to service_role;


create or replace function public.is_split_creator(p_split_id uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.splits s where s.id = p_split_id and s.creator_id = auth.uid());
$$;
create or replace function public.is_split_participant(p_split_id uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.split_participants sp where sp.split_id = p_split_id and sp.user_id = auth.uid());
$$;
revoke all on function public.is_split_creator(uuid) from public;
revoke all on function public.is_split_participant(uuid) from public;
grant execute on function public.is_split_creator(uuid) to authenticated;
grant execute on function public.is_split_participant(uuid) to authenticated;

drop policy if exists "profiles readable by signed-in users" on public.profiles;
create policy "profiles readable by signed-in users"
  on public.profiles for select to authenticated using (true);

drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own"
  on public.profiles for insert to authenticated with check (id = auth.uid());

drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own"
  on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "friendships readable by participants" on public.friendships;
create policy "friendships readable by participants"
  on public.friendships for select to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

drop policy if exists "friendships insert as requester" on public.friendships;
create policy "friendships insert as requester"
  on public.friendships for insert to authenticated
  with check (requester_id = auth.uid() and status = 'pending');

drop policy if exists "friendships update by participants" on public.friendships;
create policy "friendships update by participants"
  on public.friendships for update to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid())
  with check (requester_id = auth.uid() or addressee_id = auth.uid());

drop policy if exists "friendships delete by participants" on public.friendships;
create policy "friendships delete by participants"
  on public.friendships for delete to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

drop policy if exists "splits readable by creator or participant" on public.splits;
create policy "splits readable by creator or participant"
  on public.splits for select to authenticated
  using (creator_id = auth.uid() or public.is_split_participant(id));

drop policy if exists "splits insert own" on public.splits;
create policy "splits insert own"
  on public.splits for insert to authenticated with check (creator_id = auth.uid());

drop policy if exists "splits update own" on public.splits;
create policy "splits update own"
  on public.splits for update to authenticated
  using (creator_id = auth.uid()) with check (creator_id = auth.uid());

drop policy if exists "splits delete own" on public.splits;
create policy "splits delete own"
  on public.splits for delete to authenticated using (creator_id = auth.uid());

drop policy if exists "participants readable by creator or self" on public.split_participants;
create policy "participants readable by creator or self"
  on public.split_participants for select to authenticated
  using (user_id = auth.uid() or public.is_split_creator(split_id));

drop policy if exists "participants insert by split creator" on public.split_participants;
create policy "participants insert by split creator"
  on public.split_participants for insert to authenticated
  with check (public.is_split_creator(split_id));

drop policy if exists "participants update by creator or self" on public.split_participants;
create policy "participants update by creator or self"
  on public.split_participants for update to authenticated
  using (user_id = auth.uid() or public.is_split_creator(split_id))
  with check (user_id = auth.uid() or public.is_split_creator(split_id));

drop policy if exists "participants delete by split creator" on public.split_participants;
create policy "participants delete by split creator"
  on public.split_participants for delete to authenticated
  using (public.is_split_creator(split_id));


create or replace function public.username_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.profiles where lower(username) = lower(candidate)
  );
$$;
revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;


create or replace function public.search_profiles(query text)
returns table (id uuid, username text, display_name text, avatar_url text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.username, p.display_name, p.avatar_url
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.id <> auth.uid()
    and (lower(p.username) like '%' || lower(query) || '%' or lower(u.email) = lower(query))
  limit 10;
$$;
revoke all on function public.search_profiles(text) from public;
grant execute on function public.search_profiles(text) to authenticated;
-- AlfaSaku — chat antar pengguna (hanya antar teman yang sudah diterima).
-- Jalankan di Supabase SQL Editor pada project khusus AlfaSaku
-- (txkglllmremwaiuafjco). Idempoten: aman dijalankan ulang.
-- Isi pesan tersimpan di server; hanya pengirim dan penerima yang bisa membaca.

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint messages_not_self check (sender_id <> recipient_id)
);

create index if not exists messages_sender_created_idx
  on public.messages(sender_id, created_at desc);
create index if not exists messages_recipient_created_idx
  on public.messages(recipient_id, created_at desc);
create index if not exists messages_recipient_unread_idx
  on public.messages(recipient_id, read_at) where read_at is null;

alter table public.messages enable row level security;
alter table public.messages replica identity full;

-- Tabel baru di public tidak otomatis dapat akses Data API: grant eksplisit.
-- Update hanya kolom read_at (tanda dibaca); isi pesan tidak bisa diubah.
grant select, insert on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;
grant all on public.messages to service_role;

create or replace function public.are_friends(p_other uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = auth.uid() and f.addressee_id = p_other)
        or (f.addressee_id = auth.uid() and f.requester_id = p_other))
  );
$$;
revoke all on function public.are_friends(uuid) from public;
grant execute on function public.are_friends(uuid) to authenticated;

drop policy if exists "messages readable by sender or recipient" on public.messages;
create policy "messages readable by sender or recipient"
  on public.messages for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid());

drop policy if exists "messages insert to accepted friend" on public.messages;
create policy "messages insert to accepted friend"
  on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and public.are_friends(recipient_id));

drop policy if exists "messages mark read by recipient" on public.messages;
create policy "messages mark read by recipient"
  on public.messages for update to authenticated
  using (recipient_id = auth.uid())
  with check (recipient_id = auth.uid() and read_at is not null);

-- Realtime: pesan baru langsung sampai tanpa refresh.
do $$
begin
  alter publication supabase_realtime add table public.messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
