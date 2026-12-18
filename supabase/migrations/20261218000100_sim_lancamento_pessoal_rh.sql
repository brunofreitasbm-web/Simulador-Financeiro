-- Custos com pessoal continuam vindo do sistema de RH (folha, encargos e freelances).
-- Na tela "Lançar custos" o grupo Pessoal passa a ser só leitura: mostra o valor do RH e não aceita lançamento.
-- O RH entrega um total por coluna (não separa CLT, Estágio e PJ), então a folha aparece numa linha só.
-- Lançamentos manuais antigos de folha são mantidos como estão (continuam valendo nos meses em que foram feitos).

alter table public.sim_lancamento_categoria add column if not exists somente_leitura boolean not null default false;

insert into public.sim_lancamento_categoria (slug, rotulo, grupo, coluna, ordem, somente_leitura) values
  ('rh_folha', 'Folha (CLT, Estágio e PJ)', 'Pessoal', 'folha', 100, true)
on conflict (slug) do nothing;

-- Folha por vínculo sai da tela (histórico preservado); Freelancer e Encargos ficam, só leitura.
update public.sim_lancamento_categoria set ativo = false where slug in ('folha_clt', 'folha_estagiarios', 'folha_pj');
update public.sim_lancamento_categoria set somente_leitura = true where grupo = 'Pessoal';

-- Bloqueia lançamento novo em categoria só leitura (cobre sim_lancar e sim_lancar_recorrente).
create or replace function public.sim_lancamento_bloqueia_somente_leitura() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if exists (select 1 from sim_lancamento_categoria where slug = new.categoria and somente_leitura) then
    raise exception 'custos com pessoal vêm do sistema de RH e não aceitam lançamento';
  end if;
  return new;
end $$;
drop trigger if exists sim_lancamento_somente_leitura on public.sim_lancamento;
create trigger sim_lancamento_somente_leitura before insert on public.sim_lancamento
  for each row execute function public.sim_lancamento_bloqueia_somente_leitura();

-- Tela do operador: igual à versão anterior, mais 'somente_leitura'. Nas categorias só leitura o total/n somam
-- todos os lançamentos (antigos) da mesma coluna, para a linha consolidada refletir o que vale no mês.
create or replace function public.sim_lancamentos_mes(p_empresa_id uuid, p_competencia date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_comp date := date_trunc('month', p_competencia)::date;
  v_linha public.sim_realizado_mensal;
begin
  if not public.sim_pode_lancar(p_empresa_id) then raise exception 'não autorizado'; end if;
  select * into v_linha from sim_realizado_mensal where empresa_id = p_empresa_id and competencia = v_comp;
  return jsonb_build_object(
    'fechado', coalesce(v_linha.fechado, false),
    'categorias', coalesce((
      select jsonb_agg(jsonb_build_object(
               'slug', c.slug, 'rotulo', c.rotulo, 'grupo', c.grupo, 'coluna', c.coluna,
               'somente_leitura', c.somente_leitura,
               'total', case when c.somente_leitura then coalesce(tc.soma, 0) else coalesce(t.soma, 0) end,
               'n', case when c.somente_leitura then coalesce(tc.n, 0) else coalesce(t.n, 0) end,
               -- valor que o sistema (sync) trouxe para a mesma coluna e que o lançamento passa a substituir
               'sistema', case
                  when v_linha.detalhes -> 'sync_anterior' ? c.coluna then v_linha.detalhes -> 'sync_anterior' -> c.coluna
                  when coalesce(v_linha.campos -> c.coluna ->> 'fonte', 'manual') <> 'manual'
                       and (to_jsonb(v_linha) ->> c.coluna) is not null
                    then jsonb_build_object('valor', (to_jsonb(v_linha) ->> c.coluna)::numeric, 'fonte', v_linha.campos -> c.coluna ->> 'fonte')
                  else null end
             ) order by c.ordem)
        from sim_lancamento_categoria c
        left join (select categoria, sum(valor) as soma, count(*) as n from sim_lancamento
                    where empresa_id = p_empresa_id and competencia = v_comp and removido_em is null group by categoria) t
               on t.categoria = c.slug
        left join (select k.coluna, sum(l.valor) as soma, count(*) as n
                     from sim_lancamento l join sim_lancamento_categoria k on k.slug = l.categoria
                    where l.empresa_id = p_empresa_id and l.competencia = v_comp and l.removido_em is null group by k.coluna) tc
               on tc.coluna = c.coluna
       where c.ativo), '[]'::jsonb),
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'categoria', l.categoria, 'valor', l.valor, 'data_ref', l.data_ref,
                                          'obs', l.obs, 'created_at', l.created_at) order by l.created_at desc)
        from (select * from sim_lancamento where empresa_id = p_empresa_id and competencia = v_comp and removido_em is null
               order by created_at desc limit 30) l), '[]'::jsonb)
  );
end $$;
revoke all on function public.sim_lancamentos_mes(uuid, date) from public, anon;
grant execute on function public.sim_lancamentos_mes(uuid, date) to authenticated, service_role;
