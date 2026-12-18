-- Nova organização das categorias da tela "Lançar custos":
--   Utilidades:     Energia elétrica, Água, Condomínio, Aluguel, Internet, Planos de celular
--   Pessoal:        Folha CLT, Folha Estágio, Folha PJ, Freelancer, Encargos
--   Ocupação:       Manutenção, Investimento, Custos adicionais
--   Administrativo: Custos adicionais, Marketing, Investimentos, Oficinas, Brinquedos, Imposto sobre vendas
-- Slugs existentes são mantidos (só rótulo/grupo/ordem mudam), então nenhuma coluna muda e nenhum mês precisa
-- ser recalculado. Investimentos somam em fixos_outros; Oficinas e Brinquedos em compras; Freelancer em temporarios.
-- Pró-labore, Contador e Outros deixam de aceitar lançamentos (o histórico continua somando).

insert into public.sim_lancamento_categoria (slug, rotulo, grupo, coluna, ordem) values
  ('celular',           'Planos de celular', 'Utilidades',     'fixos_outros', 60),
  ('freelancer',        'Freelancer',        'Pessoal',        'temporarios',  130),
  ('ocup_investimento', 'Investimento',      'Ocupação',       'fixos_outros', 210),
  ('ocup_adicionais',   'Custos adicionais', 'Ocupação',       'fixos_outros', 220),
  ('adm_adicionais',    'Custos adicionais', 'Administrativo', 'fixos_outros', 300),
  ('adm_investimentos', 'Investimentos',     'Administrativo', 'fixos_outros', 320),
  ('oficinas',          'Oficinas',          'Administrativo', 'compras',      330),
  ('brinquedos',        'Brinquedos',        'Administrativo', 'compras',      340)
on conflict (slug) do nothing;

update public.sim_lancamento_categoria c set rotulo = v.rotulo, grupo = v.grupo, ordem = v.ordem, ativo = true
from (values
  ('energia',           'Energia elétrica',     'Utilidades',     10),
  ('agua',              'Água',                 'Utilidades',     20),
  ('condominio',        'Condomínio',           'Utilidades',     30),
  ('aluguel',           'Aluguel',              'Utilidades',     40),
  ('internet',          'Internet',             'Utilidades',     50),
  ('folha_clt',         'Folha CLT',            'Pessoal',        100),
  ('folha_estagiarios', 'Folha Estágio',        'Pessoal',        110),
  ('folha_pj',          'Folha PJ',             'Pessoal',        120),
  ('encargos',          'Encargos',             'Pessoal',        140),
  ('manutencao',        'Manutenção',           'Ocupação',       200),
  ('marketing',         'Marketing',            'Administrativo', 310),
  ('impostos',          'Imposto sobre vendas', 'Administrativo', 350)
) as v(slug, rotulo, grupo, ordem)
where c.slug = v.slug;

update public.sim_lancamento_categoria set ativo = false where slug in ('pro_labore', 'contador', 'outros');
