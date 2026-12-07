-- Tambah kolom role pada tabel users untuk otorisasi Super Admin
alter table users
  add column if not exists role text not null default 'user'
  check (role in ('user', 'super_admin'));

create index if not exists idx_users_role on users (role);
