-- =====================================================================
-- ERP Zinkra, site v2. Rode no SQL Editor do Supabase (pode rodar de novo sem estragar nada).
--  1) corrige a "Análise do site" (erro de GROUP BY)
--  2) guarda a localização aproximada (cidade/estado) de quem aceitou a análise
--  3) projetos do ERP passam a alimentar o site (um cadastro só)
-- Pré-requisito: erp-site.sql e erp-site-leads-e-metricas.sql já rodados.
-- =====================================================================

-- 1 e 2) localização aproximada (cidade/estado vindos da conexão; o IP NÃO é guardado)
alter table public.site_events add column if not exists geo_country text;
alter table public.site_events add column if not exists geo_region  text;
alter table public.site_events add column if not exists geo_city    text;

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
    insert into public.site_events (session_id, type, path, target, value, device, referrer, utm, geo_country, geo_region, geo_city)
    values (left(e->>'sid', 64), e->>'type', left(coalesce(nullif(e->>'path', ''), '/'), 200),
            left(e->>'target', 200), nullif(e->>'value', '')::int,
            case when e->>'device' in ('mobile','tablet','desktop') then e->>'device' end,
            left(e->>'ref', 120), left(e->>'utm', 120),
            left(e->>'country', 2), left(e->>'region', 40), left(e->>'city', 80));
  end loop;
end $$;
revoke all on function public.site_track(jsonb) from public;
grant execute on function public.site_track(jsonb) to anon, authenticated;

create or replace function public.site_metrics(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => greatest(1, least(p_days, 365))); r jsonb;
begin
  if public.erp_level('relatorios') not in ('total','read') then raise exception 'sem permissão'; end if;
  select jsonb_build_object(
    'visitantes', (select count(distinct session_id) from site_events where at >= since),
    'paginas',    (select count(*) from site_events where at >= since and type = 'pageview'),
    'leads',      (select count(*) from leads where origin = 'Site' and created_at >= since),
    'tempo_medio',(select coalesce(round(avg(value)), 0) from site_events where at >= since and type = 'leave' and value between 1 and 1800),

    'por_dia', (select coalesce(jsonb_agg(jsonb_build_object('dia', t.dia, 'visitantes', t.v, 'paginas', t.p) order by t.dia), '[]'::jsonb)
                  from (select to_char(date_trunc('day', at at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD') as dia,
                               count(distinct session_id) as v, count(*) filter (where type = 'pageview') as p
                          from site_events where at >= since group by 1) t),

    'top_paginas', (select coalesce(jsonb_agg(jsonb_build_object('path', t.path, 'visitas', t.c, 'visitantes', t.v) order by t.c desc), '[]'::jsonb)
                      from (select path, count(*) as c, count(distinct session_id) as v from site_events
                             where at >= since and type = 'pageview' group by path order by count(*) desc limit 12) t),

    'top_cliques', (select coalesce(jsonb_agg(jsonb_build_object('alvo', t.target, 'cliques', t.c) order by t.c desc), '[]'::jsonb)
                      from (select target, count(*) as c from site_events
                             where at >= since and type = 'click' and target is not null group by target order by count(*) desc limit 15) t),

    'scroll', (select coalesce(jsonb_agg(jsonb_build_object('ate', t.value, 'sessoes', t.s) order by t.value), '[]'::jsonb)
                 from (select value, count(distinct session_id) as s from site_events
                        where at >= since and type = 'scroll' and path = '/' group by value) t),

    'dispositivos', (select coalesce(jsonb_agg(jsonb_build_object('tipo', t.d, 'visitantes', t.v) order by t.v desc), '[]'::jsonb)
                       from (select coalesce(device, 'n/d') as d, count(distinct session_id) as v from site_events
                              where at >= since group by 1) t),

    'origens', (select coalesce(jsonb_agg(jsonb_build_object('origem', t.o, 'visitantes', t.v) order by t.v desc), '[]'::jsonb)
                  from (select coalesce(nullif(referrer, ''), 'Direto') as o, count(distinct session_id) as v from site_events
                         where at >= since and type = 'pageview' group by 1 order by count(distinct session_id) desc limit 8) t),

    'locais', (select coalesce(jsonb_agg(jsonb_build_object('local', t.l, 'visitantes', t.v) order by t.v desc), '[]'::jsonb)
                 from (select coalesce(nullif(concat_ws(' / ', geo_city, geo_region), ''), 'Não identificado') as l,
                              count(distinct session_id) as v from site_events
                        where at >= since group by 1 order by count(distinct session_id) desc limit 12) t),

    'saidas', (select coalesce(jsonb_agg(jsonb_build_object('path', t.path, 'saidas', t.c) order by t.c desc), '[]'::jsonb)
                 from (select l.path, count(*) as c
                         from (select distinct on (session_id) session_id, path from site_events
                                where at >= since order by session_id, at desc) l
                        group by l.path order by count(*) desc limit 8) t)
  ) into r;
  return r;
end $$;
revoke all on function public.site_metrics(int) from public;
grant execute on function public.site_metrics(int) to authenticated;

-- 3) Projetos do ERP -> site. Os campos "site_*" ficam no próprio projeto: cadastro único.
alter table public.projects add column if not exists site_published  boolean not null default false;
alter table public.projects add column if not exists site_featured   boolean not null default false;
alter table public.projects add column if not exists site_slug       text;
alter table public.projects add column if not exists site_name       text;      -- nome público (se vazio, usa o nome do projeto)
alter table public.projects add column if not exists site_kind       text;
alter table public.projects add column if not exists site_summary    text;
alter table public.projects add column if not exists site_problem    text;
alter table public.projects add column if not exists site_solution   text;
alter table public.projects add column if not exists site_result     text;
alter table public.projects add column if not exists site_techs      text[] not null default '{}';
alter table public.projects add column if not exists site_cover_url  text;
alter table public.projects add column if not exists site_motion_url text;
alter table public.projects add column if not exists site_gallery    jsonb not null default '[]'::jsonb;  -- [{"type":"image"|"video","url":"..."}]
alter table public.projects add column if not exists site_sort       int not null default 0;
create unique index if not exists projects_site_slug_idx on public.projects(site_slug) where site_slug is not null;

-- O site chama esta função: devolve só os campos públicos dos projetos marcados "Mostrar no site".
-- Nada de cliente, valor, contrato ou financeiro sai do banco.
create or replace function public.site_projects_list() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug', coalesce(p.site_slug, p.id::text),
    'name', coalesce(nullif(p.site_name, ''), p.name),
    'kind', coalesce(nullif(p.site_kind, ''), p.type, ''),
    'year', to_char(coalesce(p.delivered_on, p.starts_on, p.created_at::date), 'YYYY'),
    'summary', coalesce(p.site_summary, ''), 'problem', coalesce(p.site_problem, ''),
    'solution', coalesce(p.site_solution, ''), 'result', coalesce(p.site_result, ''),
    'techs', to_jsonb(p.site_techs), 'cover_url', p.site_cover_url, 'motion_url', p.site_motion_url,
    'gallery', p.site_gallery, 'featured', p.site_featured
  ) order by p.site_sort, p.created_at), '[]'::jsonb)
  from public.projects p
  where p.site_published and p.archived_at is null
$$;
revoke all on function public.site_projects_list() from public;
grant execute on function public.site_projects_list() to anon, authenticated;
