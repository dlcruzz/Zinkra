-- =====================================================================
-- ERP Zinkra — ETAPA 2: NÚMEROS CERTOS E DATAS REAIS
-- Rode no editor SQL do Supabase. Pode rodar de novo sem duplicar nem apagar nada.
-- Pré-requisitos (já rodados): erp-financeiro-projetos, erp-comandas, erp-desconto,
-- erp-saas e erp-repasse-parceiro.
--
-- O que faz:
--   1. "data_conferida_em": marca que você viu e confirmou a data. O que já existe fica sem
--      marca (aparece na tela Revisar datas); o que for lançado daqui para frente já nasce marcado,
--      porque as telas passam a exigir a data.
--   2. Tira a data automática do banco: lançamento sem data passa a ser recusado.
--   3. Recusa recebimento ou pagamento com data no futuro.
--   4. "recebimento_id" no abatimento: liga o desconto da comissão ao recebimento sem dinheiro
--      do cliente que também é parceiro.
--   5. Liga ao cadastro de parceiros a comissão que só tinha o nome escrito
--      (com cópia de segurança em copia_etapa2_project_comissao).
-- =====================================================================

-- 1. data conferida -------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['project_valores','project_recebimentos','project_comissao_pagamentos',
                           'project_comissao_abatimentos','saas_recebimentos']
  loop
    execute format('alter table public.%I add column if not exists data_conferida_em timestamptz', t);
    execute format('alter table public.%I alter column data_conferida_em set default now()', t);
  end loop;
end $$;

-- 2. sem data automática ---------------------------------------------------
alter table public.project_valores              alter column on_date     drop default;
alter table public.project_recebimentos         alter column received_on drop default;
alter table public.project_comissao_pagamentos  alter column paid_on     drop default;
alter table public.project_comissao_abatimentos alter column on_date     drop default;
alter table public.saas_recebimentos            alter column received_on drop default;

-- 3. dinheiro que entrou ou saiu não tem data no futuro --------------------
create or replace function public.erp_data_nao_futura() returns trigger
language plpgsql set search_path = public as $$
declare
  coluna text := tg_argv[0];
  nova date := (to_jsonb(new)->>coluna)::date;
begin
  if tg_op = 'UPDATE' and (to_jsonb(old)->>coluna)::date is not distinct from nova then
    return new;  -- a data não mudou: não trava edições de outros campos
  end if;
  if nova > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data não pode ser no futuro: lance quando o dinheiro cair ou sair.';
  end if;
  return new;
end $$;

do $$
declare par text[];
begin
  foreach par slice 1 in array array[
    ['project_recebimentos','received_on'], ['project_comissao_pagamentos','paid_on'],
    ['project_comissao_abatimentos','on_date'], ['saas_recebimentos','received_on']]
  loop
    execute format('drop trigger if exists trg_data_nao_futura on public.%I', par[1]);
    execute format('create trigger trg_data_nao_futura before insert or update on public.%I for each row execute function public.erp_data_nao_futura(%L)', par[1], par[2]);
  end loop;
end $$;

-- 4. desconto da comissão ligado ao recebimento sem dinheiro ---------------
alter table public.project_comissao_abatimentos
  add column if not exists recebimento_id uuid references public.project_recebimentos(id) on delete cascade;
create index if not exists project_comissao_abat_rec_idx
  on public.project_comissao_abatimentos (recebimento_id) where recebimento_id is not null;

-- 5. comissão só com o nome -> parceiro do cadastro ------------------------
create table if not exists public.copia_etapa2_project_comissao (like public.project_comissao);
create unique index if not exists copia_etapa2_project_comissao_id on public.copia_etapa2_project_comissao (id);
-- cópia trancada: ninguém lê nem grava pelo sistema
alter table public.copia_etapa2_project_comissao enable row level security;
revoke all on public.copia_etapa2_project_comissao from anon, authenticated, public;

with candidatos as (
  -- só quando o nome bate com exatamente UM parceiro ativo
  select c.id as comissao_id, (array_agg(p.id))[1] as partner_id
    from public.project_comissao c
    join public.partners p
      on lower(btrim(p.name)) = lower(btrim(c.partner_name)) and p.archived_at is null
   where c.partner_id is null
   group by c.id
  having count(*) = 1
), copia as (
  insert into public.copia_etapa2_project_comissao
  select c.* from public.project_comissao c join candidatos k on k.comissao_id = c.id
  on conflict (id) do nothing
)
update public.project_comissao c
   set partner_id = k.partner_id
  from candidatos k
 where c.id = k.comissao_id;

notify pgrst, 'reload schema';

-- conferência (só leitura): quantos lançamentos ainda esperam revisão de data
select 'itens' as tipo, count(*) filter (where data_conferida_em is null) as sem_revisao, count(*) as total from public.project_valores
union all select 'recebimentos', count(*) filter (where data_conferida_em is null), count(*) from public.project_recebimentos
union all select 'pagamentos de comissao', count(*) filter (where data_conferida_em is null), count(*) from public.project_comissao_pagamentos
union all select 'comissoes sem parceiro ligado', count(*) filter (where partner_id is null), count(*) from public.project_comissao;
