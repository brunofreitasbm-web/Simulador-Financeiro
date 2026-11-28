-- Config do lembrete push lida do Vault pela Edge Function sim-lembrete (service_role).
-- Segredos no Vault: sim_vapid_private, sim_vapid_public, sim_vapid_subject (criados fora das migrations, nunca versionados)
-- e sim_ops_key (já existente, do sim-sincronizar).
create or replace function public.sim_lembrete_config() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_object_agg(name, decrypted_secret) from vault.decrypted_secrets
   where name in ('sim_vapid_private','sim_vapid_public','sim_vapid_subject','sim_ops_key')
$$;
revoke all on function public.sim_lembrete_config() from public, anon, authenticated;
grant execute on function public.sim_lembrete_config() to service_role;
