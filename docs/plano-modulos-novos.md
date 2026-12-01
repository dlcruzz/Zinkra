# Módulos novos: Assinaturas, Contratos e Portfólio (proposta de 01/12/2026)

Cada um vira uma etapa própria, com arquivo SQL que não apaga nada. **Assinaturas foi construído em 01/12/2026** (`supabase/erp-assinaturas.sql`); Contratos e Portfólio ainda não.

## 1. Assinaturas

Hoje existe a tela do SaaS (produto, assinatura mensal com o nome do assinante, recebimentos). Passa a ter duas listas, sempre ligadas a um cliente (e ao projeto, quando houver):

| Lista | Para quê | Campos |
|---|---|---|
| **O cliente paga para você** | hospedagem, manutenção, mensalidade, SaaS | cliente, projeto, o quê, valor por mês, dia do vencimento, início, fim |
| **Serviços do cliente que vencem** | hospedagem, domínio e outros contratados em um fornecedor | cliente, projeto, fornecedor, custo, quem paga, data de renovação |

O sistema avisa antes de vencer, marca atrasado, prepara a mensagem de cobrança e soma no recorrente mensal. Não guarda senha de fornecedor.

## 2. Contratos

Tela com todos os contratos: cliente, projeto, valor, situação (rascunho, assinado, encerrado), datas e o arquivo guardado. Os arquivos ficam em um espaço **privado** do Supabase, visível só para o diretor. A tabela `contracts` já existe e é aproveitada.

## 3. Portfólio ligado ao site

Hoje os projetos do site estão escritos no código (`src/data/projetos.ts`) e as imagens em `public/media`. Passa a ser:

1. Tela **Portfólio** no sistema: escolhe um projeto, preenche nome, resumo, problema, solução, resultado e tecnologias, envia fotos e vídeos, ordena e liga "mostrar no site".
2. O site lê do banco só o que está marcado como publicado, e atualiza sozinho em poucos minutos.
3. Os projetos que já estão no site são levados para o banco, para nada sumir. Valores e dados do cliente nunca vão para o site.

### Onde guardar fotos e vídeos

O plano gratuito do Supabase tem cerca de 1 GB de arquivos e 5 GB de tráfego por mês, e o limite por arquivo aparece como 50 MB em uma fonte (confirmar em https://supabase.com/pricing antes de construir).

- **Recomendado:** fotos no Supabase (reduzidas pelo próprio sistema antes de enviar) e vídeos por link do YouTube (pode ser "não listado").
- Outra opção: tudo no Supabase, assinando o plano pago quando encher.

## Ordem sugerida

1. Assinaturas (é dinheiro que se repete e hoje não é cobrado sozinho).
2. Contratos com arquivo.
3. Portfólio no site.

A Etapa 3 (ajustar o saldo do caixa e das caixinhas) continua pendente; você decide se ela vem antes.

## Do menu da referência que não copiei

"Closers" virou "Funil" dentro de Leads, "Materiais" reúne as mensagens e as ideias, e "Projetos Dev" é "Projetos". Contratos e Portfólio só entram no menu quando a tela existir.
