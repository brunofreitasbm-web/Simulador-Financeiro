-- Folha de pagamento passa a ser lançada por vínculo: CLT, Estagiários e PJ.
-- Cada operação (unidade) já tem sua própria tela de lançamento, então o detalhe é por unidade.
-- As três subcategorias somam na coluna 'folha' do realizado (o DRE não muda); o detalhe por vínculo
-- fica em detalhes->'lancamentos'->'folha'->'categorias'.
insert into public.sim_lancamento_categoria (slug, rotulo, grupo, coluna, ordem) values
  ('folha_clt',        'Folha CLT',        'Pessoal', 'folha', 40),
  ('folha_estagiarios','Folha Estagiários','Pessoal', 'folha', 41),
  ('folha_pj',         'Folha PJ',         'Pessoal', 'folha', 42)
on conflict (slug) do nothing;

-- lançamentos já feitos em 'folha' viram CLT (o operador reclassifica se precisar)
update public.sim_lancamento set categoria = 'folha_clt' where categoria = 'folha';

-- a categoria genérica deixa de aceitar novos lançamentos (mantida para integridade histórica)
update public.sim_lancamento_categoria set ativo = false where slug = 'folha';

-- reabre o cálculo do detalhe por categoria nos meses com lançamento de folha
do $$
declare r record;
begin
  for r in select distinct empresa_id, competencia from public.sim_lancamento
            where categoria = 'folha_clt' and removido_em is null loop
    perform public.sim_recalcular_lancamentos(r.empresa_id, r.competencia);
  end loop;
end $$;
