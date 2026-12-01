-- =====================================================================
-- ERP Zinkra — CONSULTA DA AUDITORIA (30/11/2026). SÓ LEITURA.
-- Não cria, não altera e não apaga nada: é um único SELECT.
--
-- Como usar:
--   1. Cole este arquivo inteiro no editor SQL do Supabase e rode.
--   2. No resultado, use "Export" → "Download CSV".
--   3. Avise o nome do arquivo baixado (fica na pasta Downloads).
--
-- Não traz telefone, e-mail, Instagram, chave Pix nem mensagens.
-- Tabela que não existir no banco aparece como "ausente" (não dá erro).
-- =====================================================================
with tabelas(nome, filtro) as (values
  ('projects', ''), ('clients', ''), ('contracts', ''), ('receivables', ''), ('payables', ''),
  ('commissions', ''), ('partners', ''), ('services', ''), ('project_templates', ''),
  ('project_comandas', ''), ('project_valores', ''), ('project_recebimentos', ''), ('project_cartao', ''),
  ('project_comissao', ''), ('project_comissao_pagamentos', ''), ('project_comissao_abatimentos', ''),
  ('saas_produtos', ''), ('saas_assinaturas', ''), ('saas_recebimentos', ''),
  ('caixinhas_config', ''), ('caixinha_repasses', ''), ('caixinha_movimentos', ''),
  ('compras', ''), ('compras_reservas', ''),
  ('bank_transactions', ''), ('bank_imports', ''), ('bank_rules', ''),
  ('project_fin_log', ''),
  ('settings', $f$ where key = 'goals' $f$),
  ('goals', ''),
  ('audit_log', $f$ where table_name in ('projects','clients','contracts','receivables','payables','commissions') $f$)
),
dados as (
  select nome,
    case when to_regclass('public.' || nome) is null then to_jsonb('ausente'::text)
    else convert_from(decode((xpath('/row/j/text()', query_to_xml(format(
      $q$select encode(convert_to(coalesce(jsonb_agg(to_jsonb(x) - array['phone','email','instagram','contact_name','pdf_url','script_url','owner_id','created_by','actor','feito_por']), '[]'::jsonb)::text, 'UTF8'), 'base64') as j from public.%I x %s$q$,
      nome, filtro), false, true, '')))[1]::text, 'base64'), 'UTF8')::jsonb
    end as linhas
  from tabelas
),
-- contagens para as ligações que faltam (só números e títulos, sem trazer a tabela inteira)
ligacoes as (
  select jsonb_build_object(
    'tarefas', (select jsonb_build_object(
        'total', count(*),
        'abertas', count(*) filter (where status <> 'done'),
        'sem_projeto', count(*) filter (where project_id is null),
        'sem_projeto_abertas', count(*) filter (where project_id is null and status <> 'done'),
        'sem_cliente', count(*) filter (where client_id is null),
        'cliente_diferente_do_projeto', count(*) filter (where project_id is not null and client_id is distinct from (select p.client_id from public.projects p where p.id = t.project_id)),
        'vencidas', count(*) filter (where status <> 'done' and due_on < current_date),
        'sem_prazo', count(*) filter (where status <> 'done' and due_on is null))
      from public.tasks t where archived_at is null),
    'reunioes', (select jsonb_build_object(
        'total', count(*),
        'sem_projeto', count(*) filter (where project_id is null),
        'sem_cliente_e_sem_lead', count(*) filter (where client_id is null and lead_id is null),
        'cliente_diferente_do_projeto', count(*) filter (where project_id is not null and client_id is distinct from (select p.client_id from public.projects p where p.id = m.project_id)))
      from public.meetings m where archived_at is null),
    'propostas', (select jsonb_build_object(
        'total', count(*),
        'sem_cliente', count(*) filter (where client_id is null),
        'sem_cliente_e_sem_lead', count(*) filter (where client_id is null and lead_id is null),
        'aceitas', count(*) filter (where status = 'aceita'),
        'aceitas_sem_projeto', count(*) filter (where status = 'aceita' and not exists (
            select 1 from public.contracts c join public.projects p on p.contract_id = c.id where c.proposal_id = pr.id)))
      from public.proposals pr where archived_at is null),
    'leads', (select jsonb_build_object(
        'total', count(*),
        'ganhos', count(*) filter (where s.kind = 'won'),
        'ganhos_sem_cliente', count(*) filter (where s.kind = 'won' and l.client_id is null))
      from public.leads l left join public.pipeline_stages s on s.id = l.stage_id where l.archived_at is null),
    'marcos', (select count(*) from public.milestones),
    'horas', (select jsonb_build_object('total', count(*), 'sem_projeto_e_sem_tarefa', count(*) filter (where project_id is null and task_id is null)) from public.time_entries),
    'ideias', (select count(*) from public.ideas where archived_at is null),
    'modelos_de_projeto_itens', (select coalesce(jsonb_object_agg(template_id, n), '{}'::jsonb) from (select template_id, count(*) n from public.template_items group by template_id) z)
  ) as linhas
)
select jsonb_build_object(
  'gerado_em', now(),
  'tabelas', (select jsonb_object_agg(nome, linhas) from dados),
  'ligacoes', (select linhas from ligacoes),
  'colunas_novas', (select coalesce(jsonb_agg(table_name || '.' || column_name order by 1), '[]'::jsonb)
                      from information_schema.columns
                     where table_schema = 'public' and (table_name, column_name) in (
                       ('project_recebimentos','comissao_cents'), ('project_comissao','base'),
                       ('project_comandas','receber_previsto_em'), ('project_valores','comanda_id')))
)::text as auditoria;
