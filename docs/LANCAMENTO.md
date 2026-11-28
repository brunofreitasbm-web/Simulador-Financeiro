# Lançamento de custos pelo operador (celular)

Rota `/lancar` (PWA): operação → mês (padrão: mês anterior) → categorias. Cada conta é um lançamento (`sim_lancamento`);
`sim_recalcular_lancamentos` soma por coluna e grava em `sim_realizado_mensal` como `manual`, com o quebrado por categoria em
`detalhes.lancamentos` e o valor que o sync trazia em `detalhes.sync_anterior`. O dashboard (Realizado) mostra a quebra em
"Custos lançados pelo operador, por categoria".

**Atenção:** o lançamento substitui a coluna inteira (ex.: `fixos_outros` agrupa energia, água, internet, condomínio, contador e
outros). A tela avisa quando o sistema já trouxe valor para o grupo. Remover todos os lançamentos devolve o valor do sistema.

## Operador
1. Criar o usuário no Supabase Auth (e-mail + senha) com `app_metadata`: `{"papel": "operador"}`.
2. `insert into sim_operador_empresa (user_id, empresa_id) values (...)` para cada operação dele.
3. Ele entra em `/login` pelo modo e-mail e senha; só alcança `/lancar` e `/api/lancar/*`. No iPhone, instalar na Tela de Início.

## Lembrete push (dias 8, 12 e 15, 09:00 Belém)
- `npx web-push generate-vapid-keys`; `NEXT_PUBLIC_VAPID_PUBLIC_KEY` no Vercel; `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
  `VAPID_SUBJECT` (mailto:) nos secrets da função; `supabase functions deploy sim-lembrete --no-verify-jwt`.
- Usa o mesmo `sim_ops_key` do Vault e `SIM_OPS_KEY` do sync. Teste: `select sim_cron_lembrete(8);`.
- Pendente = operação com operador e nenhum lançamento no mês anterior. Dia 15 avisa também Bruno e Isabel (se ativaram push).
