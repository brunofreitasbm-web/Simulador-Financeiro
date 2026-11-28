-- Lançamento de custos operacionais pelo operador (celular), mês a mês por operação (sim_empresa).
--
-- - sim_lancamento: um lançamento = uma conta (energia de out/2026: R$ 1.240). Soft delete.
-- - sim_lancamento_categoria: categoria -> coluna de sim_realizado_mensal onde o total é somado.
-- - sim_recalcular_lancamentos: soma por coluna e grava no realizado como 'manual' (vence o sync, como já é a regra);
--   o detalhamento por categoria vai em detalhes.lancamentos e o valor que o sync tinha em detalhes.sync_anterior.
-- - Perfil operador: app_metadata.papel = 'operador' (definido no Supabase Auth) + sim_operador_empresa.
--   O operador não lê sim_realizado_mensal nem sim_empresa: só as RPCs abaixo.
-- - sim_push_inscricao + sim_cron_lembrete: lembrete mensal por push (PWA), dias 8, 12 e 15 (Belém).
-- - sim_empresa.descricao_operacao: descritivo da operação (o CNPJ acumula várias).

alter table public.sim_empresa add column if not exists descricao_operacao text;

update public.sim_empresa set descricao_operacao = v.d
from (values
  ('a0000000-0000-4000-8000-000000000001'::uuid, 'Playground infantil no Parque Shopping'),
  ('a0000000-0000-4000-8000-000000000002'::uuid, 'Circuito (atração) no Parque Shopping'),
  ('a0000000-0000-4000-8000-000000000003'::uuid, 'Playground infantil no Bosque Grão-Pará'),
  ('a0000000-0000-4000-8000-000000000004'::uuid, 'Centro de terapia comportamental')
) as v(id, d)
where sim_empresa.id = v.id and sim_empresa.descricao_operacao is null;

-- ---------------------------------------------------------------------------------------------
-- Papel operador
-- ---------------------------------------------------------------------------------------------
create or replace function public.sim_operador() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'papel', '') = 'operador'
$$;

create table if not exists public.sim_operador_empresa (
  user_id uuid not null references auth.users(id) on delete cascade,
  empresa_id uuid not null references public.sim_empresa(id) on delete cascade,
  primary key (user_id, empresa_id)
);
alter table public.sim_operador_empresa enable row level security;
drop policy if exists sim_operador_empresa_select on public.sim_operador_empresa;
create policy sim_operador_empresa_select on public.sim_operador_empresa
  for select to authenticated using (public.sim_autorizado() or user_id = auth.uid());
drop policy if exists sim_operador_empresa_gestor on public.sim_operador_empresa;
create policy sim_operador_empresa_gestor on public.sim_operador_empresa
  for all to authenticated using (public.sim_autorizado()) with check (public.sim_autorizado());

-- Quem pode lançar nesta empresa: gestor (todas) ou operador (as atribuídas).
create or replace function public.sim_pode_lancar(p_empresa_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.sim_autorizado()
      or (public.sim_operador() and exists (
            select 1 from public.sim_operador_empresa where user_id = auth.uid() and empresa_id = p_empresa_id))
$$;
revoke all on function public.sim_pode_lancar(uuid) from public, anon;
grant execute on function public.sim_pode_lancar(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Categorias e lançamentos
-- ---------------------------------------------------------------------------------------------
create table if not exists public.sim_lancamento_categoria (
  slug text primary key,
  rotulo text not null,
  grupo text not null,
  coluna text not null,
  ordem smallint not null,
  ativo boolean not null default true
);
alter table public.sim_lancamento_categoria enable row level security;
drop policy if exists sim_lancamento_categoria_select on public.sim_lancamento_categoria;
create policy sim_lancamento_categoria_select on public.sim_lancamento_categoria for select to authenticated using (true);

insert into public.sim_lancamento_categoria (slug, rotulo, grupo, coluna, ordem) values
  ('energia',      'Energia elétrica',      'Utilidades',     'fixos_outros',    10),
  ('agua',         'Água e esgoto',         'Utilidades',     'fixos_outros',    20),
  ('internet',     'Internet e telefone',   'Utilidades',     'fixos_outros',    30),
  ('folha',        'Folha de pagamento',    'Pessoal',        'folha',           40),
  ('encargos',     'Encargos (FGTS, INSS)', 'Pessoal',        'encargos',        50),
  ('pro_labore',   'Pró-labore',            'Pessoal',        'pro_labore',      60),
  ('aluguel',      'Aluguel',               'Ocupação',       'aluguel',         70),
  ('condominio',   'Condomínio',            'Ocupação',       'fixos_outros',    80),
  ('manutencao',   'Manutenção',            'Ocupação',       'manutencao',      90),
  ('marketing',    'Marketing',             'Administrativo', 'marketing',      100),
  ('contador',     'Contador e serviços',   'Administrativo', 'fixos_outros',   110),
  ('impostos',     'Impostos sobre vendas', 'Administrativo', 'impostos_vendas', 120),
  ('outros',       'Outros custos fixos',   'Administrativo', 'fixos_outros',   130)
on conflict (slug) do nothing;

create table if not exists public.sim_lancamento (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.sim_empresa(id) on delete cascade,
  competencia date not null check (competencia = date_trunc('month', competencia)::date),
  categoria text not null references public.sim_lancamento_categoria(slug),
  valor numeric(14,2) not null check (valor > 0),
  data_ref date,
  obs text,
  criado_por uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  removido_em timestamptz
);
create index if not exists sim_lancamento_mes_idx on public.sim_lancamento (empresa_id, competencia) where removido_em is null;
alter table public.sim_lancamento enable row level security;
-- leitura para gestor e para o operador das empresas dele; escrita só pelas RPCs
drop policy if exists sim_lancamento_select on public.sim_lancamento;
create policy sim_lancamento_select on public.sim_lancamento for select to authenticated using (public.sim_pode_lancar(empresa_id));

-- Soma os lançamentos ativos por coluna do realizado e grava como 'manual'.
create or replace function public.sim_recalcular_lancamentos(p_empresa_id uuid, p_competencia date) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_comp date := date_trunc('month', p_competencia)::date;
  v_linha public.sim_realizado_mensal;
  v_col text;
  v_soma numeric; v_n int;
  v_valor_atual numeric; v_fonte_atual text;
  v_detalhe jsonb;
  v_lanc jsonb;
  v_antes jsonb;
begin
  insert into sim_realizado_mensal (empresa_id, competencia) values (p_empresa_id, v_comp) on conflict do nothing;
  select * into v_linha from sim_realizado_mensal where empresa_id = p_empresa_id and competencia = v_comp for update;
  v_lanc := coalesce(v_linha.detalhes -> 'lancamentos', '{}'::jsonb);
  v_antes := coalesce(v_linha.detalhes -> 'sync_anterior', '{}'::jsonb);

  for v_col in select distinct coluna from sim_lancamento_categoria loop
    select coalesce(sum(l.valor), 0), count(*) into v_soma, v_n
      from sim_lancamento l join sim_lancamento_categoria c on c.slug = l.categoria
     where l.empresa_id = p_empresa_id and l.competencia = v_comp and l.removido_em is null and c.coluna = v_col;
    select coalesce(jsonb_object_agg(slug, soma), '{}'::jsonb) into v_detalhe from (
      select c.slug, sum(l.valor) as soma from sim_lancamento l join sim_lancamento_categoria c on c.slug = l.categoria
       where l.empresa_id = p_empresa_id and l.competencia = v_comp and l.removido_em is null and c.coluna = v_col
       group by c.slug) q;

    execute format('select %I from sim_realizado_mensal where empresa_id = $1 and competencia = $2', v_col)
      into v_valor_atual using p_empresa_id, v_comp;
    v_fonte_atual := coalesce(v_linha.campos -> v_col ->> 'fonte', 'manual');

    if v_n > 0 then
      -- guarda o que o sync tinha trazido, uma vez só, para o app mostrar o aviso e o gestor poder comparar
      if v_fonte_atual <> 'manual' and v_valor_atual is not null and not (v_antes ? v_col) then
        v_antes := v_antes || jsonb_build_object(v_col, jsonb_build_object('valor', v_valor_atual, 'fonte', v_fonte_atual));
      end if;
      v_lanc := v_lanc || jsonb_build_object(v_col, jsonb_build_object('total', v_soma, 'n', v_n, 'categorias', v_detalhe));
      v_linha.campos := v_linha.campos || jsonb_build_object(v_col,
        sim_realizado_campo('manual', 'manual', format('soma de %s lançamento(s) do operador', v_n)));
      execute format('update sim_realizado_mensal set %I = $1 where empresa_id = $2 and competencia = $3', v_col)
        using v_soma, p_empresa_id, v_comp;
    elsif v_lanc ? v_col then
      -- todos os lançamentos da coluna foram removidos: devolve o que o sync tinha trazido (ou libera a coluna)
      v_lanc := v_lanc - v_col;
      if v_antes ? v_col then
        v_linha.campos := v_linha.campos || jsonb_build_object(v_col,
          sim_realizado_campo(v_antes -> v_col ->> 'fonte', 'parcial', 'valor do sistema restaurado após remover os lançamentos'));
        execute format('update sim_realizado_mensal set %I = $1 where empresa_id = $2 and competencia = $3', v_col)
          using (v_antes -> v_col ->> 'valor')::numeric, p_empresa_id, v_comp;
        v_antes := v_antes - v_col;
      else
        v_linha.campos := v_linha.campos || jsonb_build_object(v_col,
          sim_realizado_campo('manual', 'sem_dados', 'lançamentos removidos'));
        execute format('update sim_realizado_mensal set %I = null where empresa_id = $1 and competencia = $2', v_col)
          using p_empresa_id, v_comp;
      end if;
    end if;
  end loop;

  update sim_realizado_mensal
     set campos = v_linha.campos,
         detalhes = coalesce(detalhes, '{}'::jsonb) || jsonb_build_object('lancamentos', v_lanc, 'sync_anterior', v_antes),
         updated_at = now()
   where empresa_id = p_empresa_id and competencia = v_comp;
  update sim_realizado_mensal set status = sim_realizado_status(campos)
   where empresa_id = p_empresa_id and competencia = v_comp;
end $$;
revoke all on function public.sim_recalcular_lancamentos(uuid, date) from public, anon, authenticated;

-- Lança uma conta. Devolve o resumo do mês para a tela atualizar sem nova ida ao servidor.
create or replace function public.sim_lancar(p_empresa_id uuid, p_competencia date, p_categoria text, p_valor numeric,
                                             p_data_ref date default null, p_obs text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_comp date := date_trunc('month', p_competencia)::date;
  v_atual date := date_trunc('month', (now() at time zone 'America/Belem'))::date;
begin
  if not public.sim_pode_lancar(p_empresa_id) then raise exception 'não autorizado'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'valor deve ser maior que zero'; end if;
  if v_comp > v_atual then raise exception 'mês futuro não aceita lançamento'; end if;
  if not exists (select 1 from sim_lancamento_categoria where slug = p_categoria and ativo) then raise exception 'categoria inválida'; end if;
  if exists (select 1 from sim_realizado_mensal where empresa_id = p_empresa_id and competencia = v_comp and fechado) then
    raise exception 'mês fechado: peça ao gestor para reabrir';
  end if;
  insert into sim_lancamento (empresa_id, competencia, categoria, valor, data_ref, obs)
  values (p_empresa_id, v_comp, p_categoria, round(p_valor, 2), p_data_ref, nullif(trim(p_obs), ''));
  perform sim_recalcular_lancamentos(p_empresa_id, v_comp);
  return public.sim_lancamentos_mes(p_empresa_id, v_comp);
end $$;
revoke all on function public.sim_lancar(uuid, date, text, numeric, date, text) from public, anon;
grant execute on function public.sim_lancar(uuid, date, text, numeric, date, text) to authenticated, service_role;

create or replace function public.sim_remover_lancamento(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  l public.sim_lancamento;
begin
  select * into l from sim_lancamento where id = p_id and removido_em is null;
  if not found then raise exception 'lançamento não encontrado'; end if;
  if not public.sim_pode_lancar(l.empresa_id) then raise exception 'não autorizado'; end if;
  if exists (select 1 from sim_realizado_mensal where empresa_id = l.empresa_id and competencia = l.competencia and fechado) then
    raise exception 'mês fechado: peça ao gestor para reabrir';
  end if;
  update sim_lancamento set removido_em = now() where id = p_id;
  perform sim_recalcular_lancamentos(l.empresa_id, l.competencia);
  return public.sim_lancamentos_mes(l.empresa_id, l.competencia);
end $$;
revoke all on function public.sim_remover_lancamento(uuid) from public, anon;
grant execute on function public.sim_remover_lancamento(uuid) to authenticated, service_role;

-- Tela do operador: categorias com total do mês, últimos lançamentos e o aviso do que o sync já trouxe.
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
               'total', coalesce(t.soma, 0), 'n', coalesce(t.n, 0),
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

-- Operações visíveis ao usuário na tela de lançamento: o operador vê só as dele; o gestor vê todas.
create or replace function public.sim_empresas_lancamento() returns table (
  id uuid, nome text, cnpj text, descricao_operacao text, pendente boolean, tem_operador boolean
)
language sql stable security definer set search_path = public, pg_temp as $$
  select e.id, coalesce(nullif(e.nome_fantasia, ''), e.razao_social), e.cnpj, e.descricao_operacao,
         not exists (select 1 from sim_lancamento l
                      where l.empresa_id = e.id and l.removido_em is null
                        and l.competencia = (date_trunc('month', (now() at time zone 'America/Belem')) - interval '1 month')::date),
         exists (select 1 from sim_operador_empresa o2 where o2.empresa_id = e.id)
    from sim_empresa e
   where public.sim_autorizado()
      or (public.sim_operador() and exists (select 1 from sim_operador_empresa o where o.user_id = auth.uid() and o.empresa_id = e.id))
   order by 2
$$;
revoke all on function public.sim_empresas_lancamento() from public, anon;
grant execute on function public.sim_empresas_lancamento() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Push (PWA): inscrições e disparo do lembrete
-- ---------------------------------------------------------------------------------------------
create table if not exists public.sim_push_inscricao (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  ultimo_envio_ok timestamptz
);
alter table public.sim_push_inscricao enable row level security;
drop policy if exists sim_push_inscricao_proprio on public.sim_push_inscricao;
create policy sim_push_inscricao_proprio on public.sim_push_inscricao
  for all to authenticated using (user_id = auth.uid() or public.sim_autorizado()) with check (user_id = auth.uid());

-- Dispara a Edge Function sim-lembrete nos dias 8, 12 e 15 (America/Belem). Mesma chave x-ops-key do sim-sincronizar.
create or replace function public.sim_cron_lembrete(p_forcar_dia int default null) returns text
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_dia int := coalesce(p_forcar_dia, extract(day from (now() at time zone 'America/Belem'))::int);
  v_chave text;
  v_req bigint;
begin
  if v_dia not in (8, 12, 15) then return format('skip: dia %s sem lembrete', v_dia); end if;
  select decrypted_secret into v_chave from vault.decrypted_secrets where name = 'sim_ops_key';
  if v_chave is null then return 'skip: segredo sim_ops_key ausente no Vault'; end if;
  select net.http_post(
    url := 'https://ivjvpdzsfjdpyabbzzuj.supabase.co/functions/v1/sim-lembrete',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-ops-key', v_chave),
    body := jsonb_build_object('dia', v_dia),
    timeout_milliseconds := 60000
  ) into v_req;
  return format('disparado dia %s (net request %s)', v_dia, v_req);
end $$;
revoke all on function public.sim_cron_lembrete(int) from public, anon, authenticated;

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'sim-lembrete-lancamento';
  -- 12:00 UTC = 09:00 America/Belem
  perform cron.schedule('sim-lembrete-lancamento', '0 12 * * *', $cron$ select public.sim_cron_lembrete(); $cron$);
end $$;
