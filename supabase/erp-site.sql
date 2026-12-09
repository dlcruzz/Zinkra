-- =====================================================================
-- ERP Zinkra: aba "Site" (projetos do site) + mapa de clientes por estado
-- Rode uma vez no SQL Editor do Supabase. Pode rodar de novo sem estragar nada.
-- =====================================================================

-- 1) Estado (UF) do cliente. Só o estado, nunca endereço.
alter table public.clients add column if not exists state text;
alter table public.clients drop constraint if exists clients_state_chk;
alter table public.clients add constraint clients_state_chk
  check (state is null or state in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'));

-- 2) Projetos que aparecem no site
create table if not exists public.site_projects (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  kind        text not null default '',            -- ex.: "Sistema de sinalização digital"
  year        text not null default to_char(now(), 'YYYY'),
  summary     text not null default '',
  problem     text not null default '',
  solution    text not null default '',
  result      text not null default '',
  techs       text[] not null default '{}',
  cover_url   text,                                 -- imagem de capa
  motion_url  text,                                 -- vídeo "motion" do projeto
  gallery     jsonb not null default '[]'::jsonb,   -- [{"type":"image"|"video","url":"..."}]
  concept     boolean not null default false,       -- projeto conceito / em breve
  featured    boolean not null default false,       -- aparece na home
  published   boolean not null default false,
  sort        int not null default 0,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists site_projects_pub_idx on public.site_projects(published, sort);

drop trigger if exists site_projects_touch on public.site_projects;
create trigger site_projects_touch before update on public.site_projects
  for each row execute function public.touch_updated_at();

alter table public.site_projects enable row level security;
drop policy if exists site_projects_public on public.site_projects;
drop policy if exists site_projects_staff_read on public.site_projects;
drop policy if exists site_projects_write on public.site_projects;
-- visitante do site lê só o que está publicado
create policy site_projects_public on public.site_projects for select to anon, authenticated using (published);
-- equipe com acesso a "projetos" vê também os rascunhos
create policy site_projects_staff_read on public.site_projects for select to authenticated
  using (public.erp_level('projetos') in ('total','read','own'));
create policy site_projects_write on public.site_projects for all to authenticated
  using (public.erp_level('projetos') = 'total') with check (public.erp_level('projetos') = 'total');

-- 3) Mapa: o site chama esta função e recebe SÓ a contagem por estado.
--    Nenhum nome, telefone ou dado de cliente sai do banco.
create or replace function public.site_client_states()
returns table(uf text, total int)
language sql stable security definer set search_path = public as $$
  select c.state as uf, count(*)::int as total
    from public.clients c
   where c.state is not null and c.archived_at is null and c.status = 'ativo'
   group by c.state
$$;
revoke all on function public.site_client_states() from public;
grant execute on function public.site_client_states() to anon, authenticated;

-- 4) Pasta pública de mídia (fotos e vídeos do site). Limite de 200 MB por arquivo.
insert into storage.buckets (id, name, public, file_size_limit)
values ('site-midia', 'site-midia', true, 209715200)
on conflict (id) do update set public = true, file_size_limit = 209715200;

drop policy if exists site_midia_read on storage.objects;
drop policy if exists site_midia_insert on storage.objects;
drop policy if exists site_midia_update on storage.objects;
drop policy if exists site_midia_delete on storage.objects;
create policy site_midia_read   on storage.objects for select to anon, authenticated using (bucket_id = 'site-midia');
create policy site_midia_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'site-midia' and public.erp_level('projetos') = 'total');
create policy site_midia_update on storage.objects for update to authenticated
  using (bucket_id = 'site-midia' and public.erp_level('projetos') = 'total');
create policy site_midia_delete on storage.objects for delete to authenticated
  using (bucket_id = 'site-midia' and public.erp_level('projetos') = 'total');
