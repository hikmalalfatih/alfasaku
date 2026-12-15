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
