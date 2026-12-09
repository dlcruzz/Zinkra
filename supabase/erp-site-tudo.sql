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


-- =====================================================================
-- ERP Zinkra: leads que chegam pelo site + rastreamento de visitas
-- Rode DEPOIS de erp-site.sql, no SQL Editor do Supabase. Pode rodar de novo sem estragar nada.
-- =====================================================================

-- 1) Lead do site cai no CRM (tabela leads) com origem "Site"
alter table public.leads add column if not exists site_session text;   -- liga o lead ao caminho que ele fez no site
alter table public.leads add column if not exists site_page text;      -- página em que ele preencheu
create index if not exists leads_site_session_idx on public.leads(site_session) where site_session is not null;

create or replace function public.site_submit_lead(
  p_name text, p_phone text, p_interest text default null, p_message text default null,
  p_session text default null, p_page text default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_name   text := left(btrim(coalesce(p_name, '')), 80);
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_pipe   uuid;
  v_stage  uuid;
  v_id     uuid;
begin
  if char_length(v_name) < 2 or char_length(v_digits) < 10 or char_length(v_digits) > 13 then
    return 'invalido';
  end if;

  -- mesmo telefone nas últimas 24 h: não duplica, só avisa no lead que ele voltou
  select id into v_id from public.leads
   where phone_digits = v_digits and archived_at is null and created_at > now() - interval '24 hours'
   order by created_at desc limit 1;
  if v_id is not null then
    update public.leads
       set notes = coalesce(notes || E'\n', '') || 'Preencheu o formulário do site de novo em ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') || '.',
           next_step_at = current_date
     where id = v_id;
    return 'ok';
  end if;

  -- funil: "quente" se existir, senão "fria", senão o primeiro
  select id into v_pipe from public.pipelines
   where active order by (slug = 'quente') desc, (slug = 'fria') desc, sort limit 1;
  select id into v_stage from public.pipeline_stages where pipeline_id = v_pipe order by sort limit 1;

  insert into public.leads (company, phone, niche, origin, pipeline_id, stage_id, notes,
                            next_step, next_step_at, site_session, site_page, estimated_value_cents)
  values (v_name, p_phone, left(nullif(btrim(coalesce(p_interest, '')), ''), 80), 'Site', v_pipe, v_stage,
          left(nullif(btrim(coalesce(p_message, '')), ''), 1000),
          'Responder o lead que veio do site', current_date,
          left(p_session, 64), left(p_page, 200), 0);
  return 'ok';
end $$;
revoke all on function public.site_submit_lead(text, text, text, text, text, text) from public;
grant execute on function public.site_submit_lead(text, text, text, text, text, text) to anon, authenticated;

-- 2) Eventos de navegação (só chegam se o visitante aceitou o aviso de cookies)
create table if not exists public.site_events (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  session_id text not null,
  type       text not null check (type in ('pageview','click','scroll','leave','lead')),
  path       text not null default '/',
  target     text,        -- clique: o que foi apertado (texto/destino)
  value      int,         -- scroll: % da página; leave: segundos na página
  device     text,        -- mobile | tablet | desktop
  referrer   text,        -- domínio de origem
  utm        text        -- utm_source/utm_campaign
);
create index if not exists site_events_at_idx on public.site_events(at desc);
create index if not exists site_events_session_idx on public.site_events(session_id, at);
create index if not exists site_events_path_idx on public.site_events(path, type);

alter table public.site_events enable row level security;
drop policy if exists site_events_read on public.site_events;
create policy site_events_read on public.site_events for select to authenticated
  using (public.erp_level('relatorios') in ('total','read'));
drop policy if exists site_events_delete on public.site_events;
create policy site_events_delete on public.site_events for delete to authenticated
  using (public.erp_level('relatorios') = 'total');

-- O site manda lotes de até 40 eventos por esta função (visitante não escreve direto na tabela).
create or replace function public.site_track(p_events jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare e jsonb; n int := 0;
begin
  if jsonb_typeof(p_events) <> 'array' then return; end if;
  for e in select * from jsonb_array_elements(p_events) loop
    exit when n >= 40;
    n := n + 1;
    if coalesce(e->>'type', '') not in ('pageview','click','scroll','leave','lead') then continue; end if;
    if char_length(coalesce(e->>'sid', '')) < 8 then continue; end if;
    insert into public.site_events (session_id, type, path, target, value, device, referrer, utm)
    values (left(e->>'sid', 64), e->>'type', left(coalesce(nullif(e->>'path', ''), '/'), 200),
            left(e->>'target', 200), nullif(e->>'value', '')::int,
            case when e->>'device' in ('mobile','tablet','desktop') then e->>'device' end,
            left(e->>'ref', 120), left(e->>'utm', 120));
  end loop;
end $$;
revoke all on function public.site_track(jsonb) from public;
grant execute on function public.site_track(jsonb) to anon, authenticated;

-- 3) Resumo para a tela "Análise do site" do ERP (já agregado: o ERP não precisa baixar milhares de linhas)
create or replace function public.site_metrics(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(p_days, 365))); r jsonb;
begin
  if public.erp_level('relatorios') not in ('total','read') then raise exception 'sem permissão'; end if;
  select jsonb_build_object(
    'visitantes', (select count(distinct session_id) from site_events where at >= since),
    'paginas', (select count(*) from site_events where at >= since and type = 'pageview'),
    'leads', (select count(*) from leads where origin = 'Site' and created_at >= since),
    'tempo_medio', (select coalesce(round(avg(value)), 0) from site_events where at >= since and type = 'leave' and value between 1 and 1800),
    'por_dia', (select coalesce(jsonb_agg(x order by x->>'dia'), '[]') from (
        select jsonb_build_object('dia', to_char(date_trunc('day', at at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD'),
               'visitantes', count(distinct session_id), 'paginas', count(*) filter (where type = 'pageview')) x
        from site_events where at >= since group by 1) t),
    'top_paginas', (select coalesce(jsonb_agg(x), '[]') from (
        select jsonb_build_object('path', path, 'visitas', count(*), 'visitantes', count(distinct session_id)) x
        from site_events where at >= since and type = 'pageview' group by path order by count(*) desc limit 12) t),
    'top_cliques', (select coalesce(jsonb_agg(x), '[]') from (
        select jsonb_build_object('alvo', target, 'cliques', count(*)) x
        from site_events where at >= since and type = 'click' and target is not null group by target order by count(*) desc limit 15) t),
    'scroll', (select coalesce(jsonb_agg(x order by (x->>'ate')::int), '[]') from (
        select jsonb_build_object('ate', value, 'sessoes', count(distinct session_id)) x
        from site_events where at >= since and type = 'scroll' and path = '/' group by value) t),
    'dispositivos', (select coalesce(jsonb_agg(x), '[]') from (
        select jsonb_build_object('tipo', coalesce(device, 'n/d'), 'visitantes', count(distinct session_id)) x
        from site_events where at >= since group by device) t),
    'origens', (select coalesce(jsonb_agg(x), '[]') from (
        select jsonb_build_object('origem', coalesce(nullif(referrer, ''), 'Direto'), 'visitantes', count(distinct session_id)) x
        from site_events where at >= since and type = 'pageview' group by 1 order by count(distinct session_id) desc limit 8) t),
    'saidas', (select coalesce(jsonb_agg(x), '[]') from (
        select jsonb_build_object('path', path, 'saidas', count(*)) x from (
          select distinct on (session_id) session_id, path from site_events
           where at >= since order by session_id, at desc) l group by path order by count(*) desc limit 8) t)
  ) into r;
  return r;
end $$;
revoke all on function public.site_metrics(int) from public;
grant execute on function public.site_metrics(int) to authenticated;

-- 4) Caminho de uma visita (para ver o que um lead fez antes de preencher)
create or replace function public.site_journey(p_session text) returns table(at timestamptz, type text, path text, target text, value int)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.erp_level('relatorios') not in ('total','read') and public.erp_level('crm') = 'none' then raise exception 'sem permissão'; end if;
  return query select e.at, e.type, e.path, e.target, e.value from site_events e where e.session_id = p_session order by e.at limit 300;
end $$;
revoke all on function public.site_journey(text) from public;
grant execute on function public.site_journey(text) to authenticated;
