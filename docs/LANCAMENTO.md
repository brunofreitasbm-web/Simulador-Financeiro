# Lançamento de custos pelo operador (celular)

Rota `/lancar` (PWA): operação → mês (padrão: mês anterior) → categorias. Cada conta é um lançamento (`sim_lancamento`);
`sim_recalcular_lancamentos` soma por coluna e grava em `sim_realizado_mensal` como `manual`, com o quebrado por categoria em
`detalhes.lancamentos` e o valor que o sync trazia em `detalhes.sync_anterior`. O dashboard (Realizado) mostra a quebra em
"Custos lançados pelo operador, por categoria".

**Atenção:** o lançamento substitui a coluna inteira (ex.: `fixos_outros` agrupa energia, água, internet, condomínio, contador e
outros). A tela avisa quando o sistema já trouxe valor para o grupo. Remover todos os lançamentos devolve o valor do sistema.

## Gestor (Bruno e Isabela)
No menu lateral da empresa, **Lançar despesas** (`/empresas/[id]/lancar`) abre a mesma plataforma do operador, com o mesmo componente, as mesmas rotas `/api/lancar/*` e as mesmas RPCs. Lançamentos de gestor e de operador se misturam na mesma lista do mês, e os dois podem remover itens. A UI não mostra quem lançou (`sim_lancamento.criado_por` guarda).

O início (`/empresas`) mostra o painel de pendências do mês anterior por operação (categorias lançadas, total, sem operador, mês fechado); cada linha abre o lançamento daquele mês.

## Operador
1. Criar o usuário no Supabase Auth (e-mail + senha) com `app_metadata`: `{"papel": "operador"}`.
2. `insert into sim_operador_empresa (user_id, empresa_id) values (...)` para cada operação dele.
3. Ele entra em `/login` pelo modo e-mail e senha; só alcança `/lancar` e `/api/lancar/*`. No iPhone, instalar na Tela de Início.

## Lembrete push (dias 8, 12 e 15, 09:00 Belém)
- Já configurado: chaves VAPID no Vault (`sim_vapid_private`, `sim_vapid_public`, `sim_vapid_subject`), RPC `sim_lembrete_config`
  (só `service_role`), função `sim-lembrete` publicada (`verify_jwt=false`, autentica por `x-ops-key` = `sim_ops_key`) e
  `NEXT_PUBLIC_VAPID_PUBLIC_KEY` no Vercel (vale a partir do próximo deploy).
- Trocar as chaves: gere um par novo (`npx web-push generate-vapid-keys`), atualize os três secrets do Vault e a variável do Vercel;
  as inscrições antigas deixam de valer e cada aparelho precisa reativar o lembrete.
- Teste manual: `select sim_cron_lembrete(8);` e veja `net._http_response`.
- Pendente = operação com operador e nenhum lançamento no mês anterior. Dia 15 avisa também Bruno e Isabel (se ativaram push).
