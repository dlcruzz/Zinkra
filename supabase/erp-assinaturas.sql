-- =====================================================================
-- ERP Zinkra — ASSINATURAS
-- Rode no SQL Editor do Supabase. Idempotente: pode rodar de novo.
-- Só ADICIONA: não apaga nem altera nenhum registro que já existe.
-- Pré-requisito: erp-schema.sql (usa clients, projects, profiles,
-- erp_level() e touch_updated_at()).
--
--   saas_assinaturas.client_id   liga a assinatura do SaaS a um cliente (opcional)
--   servicos_cliente             hospedagem, domínio e outros serviços do cliente
--                                que vencem. Só datas e valores: NÃO guarda senha.
--
-- Dinheiro em centavos (bigint). Nenhum dado real vem neste arquivo.
-- Segurança: mesmo padrão do financeiro (erp_level('financeiro')).
-- =====================================================================

do $$
begin
  if to_regclass('public.saas_assinaturas') is not null then
    alter table public.saas_assinaturas
      add column if not exists client_id uuid references public.clients(id) on delete set null;
    create index if not exists saas_assinaturas_cliente_idx on public.saas_assinaturas (client_id);
  end if;
end $$;

create table if not exists public.servicos_cliente (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients(id) on delete restrict,
  project_id  uuid references public.projects(id) on delete set null,
  tipo        text not null default 'hospedagem' check (tipo in ('hospedagem','dominio','banco','email','outro')),
  nome        text not null check (btrim(nome) <> ''),
  fornecedor  text,
  custo_cents bigint not null default 0 check (custo_cents >= 0),   -- quanto custa a cada período
  periodo     text not null default 'anual' check (periodo in ('mensal','anual')),
  quem_paga   text not null default 'cliente' check (quem_paga in ('cliente','zinkra')),
  vence_em    date not null,
  aviso_dias  integer not null default 15 check (aviso_dias between 0 and 90),
  renovado_em date,
  notes       text,
  owner_id    uuid default auth.uid() references public.profiles(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  archived_at timestamptz
);

create index if not exists servicos_cliente_vence_idx   on public.servicos_cliente (vence_em) where archived_at is null;
create index if not exists servicos_cliente_cliente_idx on public.servicos_cliente (client_id);

do $$
declare t text;
begin
  foreach t in array array['servicos_cliente']
  loop
    execute format('drop trigger if exists trg_touch on public.%I', t);
    execute format('create trigger trg_touch before update on public.%I for each row execute function public.touch_updated_at()', t);
    -- histórico automático, se o erp-comandas.sql já foi rodado
    if to_regprocedure('public.fin_log()') is not null then
      execute format('drop trigger if exists trg_fin_log on public.%I', t);
      execute format('create trigger trg_fin_log after insert or update or delete on public.%I for each row execute function public.fin_log()', t);
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, public', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format($f$create policy %I on public.%I for select using (
        (select public.erp_level('financeiro')) in ('total','read')
        or ((select public.erp_level('financeiro')) = 'own' and owner_id = (select auth.uid())))$f$, t || '_select', t);
    execute format($f$create policy %I on public.%I for insert with check (
        (select public.erp_level('financeiro')) = 'total'
        or ((select public.erp_level('financeiro')) = 'own' and owner_id = (select auth.uid())))$f$, t || '_insert', t);
    execute format($f$create policy %I on public.%I for update using (
        (select public.erp_level('financeiro')) = 'total'
        or ((select public.erp_level('financeiro')) = 'own' and owner_id = (select auth.uid())))
        with check ((select public.erp_level('financeiro')) = 'total'
        or ((select public.erp_level('financeiro')) = 'own' and owner_id = (select auth.uid())))$f$, t || '_update', t);
    execute format($f$create policy %I on public.%I for delete using (
        (select public.erp_level('financeiro')) = 'total')$f$, t || '_delete', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
