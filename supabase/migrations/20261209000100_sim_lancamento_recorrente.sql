-- Lançamento recorrente: o operador marca "repetir até dezembro" ao lançar uma despesa e o mesmo valor
-- é preenchido do mês lançado até dezembro do mesmo ano.
--
-- - O mês lançado segue as regras de sim_lancar (sempre insere; não aceita mês futuro).
-- - Os meses seguintes aceitam mês futuro (é previsão), mas são PULADOS se já houver lançamento ativo
--   da mesma categoria ou se o mês estiver fechado.
-- - data_ref não é replicada (é a data da conta original); obs é.
-- - Cada cópia é um lançamento comum: remover apaga só aquele mês (sim_remover_lancamento).
create or replace function public.sim_lancar_recorrente(p_empresa_id uuid, p_competencia date, p_categoria text, p_valor numeric,
                                                        p_data_ref date default null, p_obs text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_comp date := date_trunc('month', p_competencia)::date;
  v_mes date;
  v_criados int := 0;
  v_pulados_existentes int := 0;
  v_pulados_fechados int := 0;
  v_res jsonb;
begin
  -- primeiro mês: mesmas validações e mesmo efeito de um lançamento comum
  v_res := public.sim_lancar(p_empresa_id, v_comp, p_categoria, p_valor, p_data_ref, p_obs);

  for v_mes in select generate_series(v_comp + interval '1 month', make_date(extract(year from v_comp)::int, 12, 1), interval '1 month')::date loop
    if exists (select 1 from sim_realizado_mensal where empresa_id = p_empresa_id and competencia = v_mes and fechado) then
      v_pulados_fechados := v_pulados_fechados + 1;
    elsif exists (select 1 from sim_lancamento where empresa_id = p_empresa_id and competencia = v_mes
                     and categoria = p_categoria and removido_em is null) then
      v_pulados_existentes := v_pulados_existentes + 1;
    else
      insert into sim_lancamento (empresa_id, competencia, categoria, valor, obs)
      values (p_empresa_id, v_mes, p_categoria, round(p_valor, 2), nullif(trim(p_obs), ''));
      perform sim_recalcular_lancamentos(p_empresa_id, v_mes);
      v_criados := v_criados + 1;
    end if;
  end loop;

  return v_res || jsonb_build_object('recorrencia', jsonb_build_object(
    'criados', v_criados, 'puladosExistentes', v_pulados_existentes, 'puladosFechados', v_pulados_fechados));
end $$;
revoke all on function public.sim_lancar_recorrente(uuid, date, text, numeric, date, text) from public, anon;
grant execute on function public.sim_lancar_recorrente(uuid, date, text, numeric, date, text) to authenticated, service_role;
