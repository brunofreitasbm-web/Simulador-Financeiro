// Lembrete mensal por push (PWA) para o operador lançar os custos do mês anterior.
//
// POST { dia: 8 | 12 | 15 }   (disparado pelo cron sim_cron_lembrete, 09:00 America/Belem)
//   - "pendente" = operação atribuída a um operador (sim_operador_empresa) sem nenhum lançamento no mês anterior.
//   - dias 8, 12 e 15: push ao operador com a lista das operações pendentes (nome + descritivo).
//   - dia 15: além do operador, push aos gestores (e-mails em GESTORES) que ativaram os lembretes.
//   - Inscrição que o serviço de push recusa (404/410) é apagada; envio ok grava ultimo_envio_ok.
//
// Auth: header x-ops-key igual à chave do sim-sincronizar (secret SIM_OPS_KEY ou Vault sim_ops_key).
// Config: VAPID e chave de operação vêm do Vault via RPC sim_lembrete_config (service_role); os secrets VAPID_* /
//         SIM_OPS_KEY da função servem só de fallback e NÃO têm precedência (já existem para outros fluxos de push).
//         (SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já vêm injetados). Deploy com verify_jwt=false.
// Gerar as chaves VAPID uma vez:  npx web-push generate-vapid-keys

import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const GESTORES = ["brunofreitasbm@gmail.com", "isabella.vgoncalves@gmail.com"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

type Inscricao = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };
type Empresa = { id: string; nome: string; descricao: string | null };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function igualSeguro(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Mês anterior a hoje em Belém: { comp: 'YYYY-MM-01', rotulo: 'out/2026' } */
function mesAnterior(): { comp: string; rotulo: string } {
  const d = new Date(Date.now() - 3 * 3600 * 1000);
  const idx = d.getUTCFullYear() * 12 + d.getUTCMonth() - 1;
  const ano = Math.floor(idx / 12), mes = (idx % 12) + 1;
  return { comp: `${ano}-${String(mes).padStart(2, "0")}-01`, rotulo: `${MESES[mes - 1]}/${ano}` };
}

const linha = (e: Empresa) => (e.descricao ? `${e.nome} (${e.descricao})` : e.nome);

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "use POST" }, 405);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: cfg } = await sb.rpc("sim_lembrete_config");
  const c = (cfg ?? {}) as Record<string, string>;
  const opsKey = c.sim_ops_key || Deno.env.get("SIM_OPS_KEY") || "";
  const headerKey = req.headers.get("x-ops-key") ?? "";
  if (!opsKey || !headerKey || !igualSeguro(headerKey, opsKey)) return json({ error: "não autorizado" }, 401);

  // Vault primeiro: o projeto tem outros usos de push com VAPID_* próprios nos secrets (outro par de chaves, outro subject).
  const pub = c.sim_vapid_public || Deno.env.get("VAPID_PUBLIC_KEY"), priv = c.sim_vapid_private || Deno.env.get("VAPID_PRIVATE_KEY"),
    subj = c.sim_vapid_subject || Deno.env.get("VAPID_SUBJECT");
  if (!pub || !priv || !subj) return json({ error: "chaves VAPID ausentes (Vault sim_vapid_* ou secrets da função)" }, 500);
  webpush.setVapidDetails(subj, pub, priv);

  const body = await req.json().catch(() => ({}));
  const dia = Number(body?.dia);
  if (![8, 12, 15].includes(dia)) return json({ error: "dia deve ser 8, 12 ou 15" }, 400);

  const { comp, rotulo } = mesAnterior();

  const [{ data: vinculos, error: e1 }, { data: feitos, error: e2 }] = await Promise.all([
    sb.from("sim_operador_empresa").select("user_id, empresa_id, sim_empresa(id, razao_social, nome_fantasia, descricao_operacao)"),
    sb.from("sim_lancamento").select("empresa_id").eq("competencia", comp).is("removido_em", null),
  ]);
  if (e1 || e2) return json({ error: (e1 ?? e2)!.message }, 500);
  const comLancamento = new Set((feitos ?? []).map((l) => l.empresa_id as string));

  // pendências por operador e no total
  const porOperador = new Map<string, Empresa[]>();
  const todas = new Map<string, Empresa>();
  for (const v of vinculos ?? []) {
    const e = v.sim_empresa as unknown as { id: string; razao_social: string; nome_fantasia: string | null; descricao_operacao: string | null } | null;
    if (!e || comLancamento.has(e.id)) continue;
    const emp: Empresa = { id: e.id, nome: e.nome_fantasia || e.razao_social, descricao: e.descricao_operacao };
    todas.set(e.id, emp);
    porOperador.set(v.user_id as string, [...(porOperador.get(v.user_id as string) ?? []), emp]);
  }
  if (todas.size === 0) return json({ dia, mes: rotulo, pendentes: 0, enviados: 0, obs: "nada pendente" });

  // destinatários
  const alvos = new Map<string, { titulo: string; corpo: string; url: string }>();
  for (const [uid, lista] of porOperador) {
    alvos.set(uid, {
      titulo: dia === 15 ? `Último aviso: custos de ${rotulo}` : `Hora de lançar os custos de ${rotulo}`,
      corpo: lista.map(linha).join("; "),
      url: lista.length === 1 ? `/lancar/${lista[0].id}?mes=${comp.slice(0, 7)}` : "/lancar",
    });
  }
  if (dia === 15) {
    const { data: usuarios } = await sb.auth.admin.listUsers({ perPage: 200 });
    for (const u of usuarios?.users ?? []) {
      if (u.email && GESTORES.includes(u.email.toLowerCase())) {
        alvos.set(u.id, { titulo: `Custos de ${rotulo} sem lançamento`, corpo: [...todas.values()].map(linha).join("; "), url: "/empresas" });
      }
    }
  }

  const { data: insc, error: e3 } = await sb.from("sim_push_inscricao").select("id, user_id, endpoint, p256dh, auth").in("user_id", [...alvos.keys()]);
  if (e3) return json({ error: e3.message }, 500);

  let enviados = 0, removidos = 0, falhas = 0;
  for (const i of (insc ?? []) as Inscricao[]) {
    const msg = alvos.get(i.user_id)!;
    try {
      await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } },
        JSON.stringify({ ...msg, tag: `lancamento-${comp.slice(0, 7)}` }), { TTL: 60 * 60 * 24 });
      await sb.from("sim_push_inscricao").update({ ultimo_envio_ok: new Date().toISOString() }).eq("id", i.id);
      enviados++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) { await sb.from("sim_push_inscricao").delete().eq("id", i.id); removidos++; }
      else falhas++;
    }
  }
  const semInscricao = [...alvos.keys()].filter((u) => !(insc ?? []).some((i) => i.user_id === u)).length;
  return json({ dia, mes: rotulo, pendentes: todas.size, destinatarios: alvos.size, enviados, removidos, falhas, sem_inscricao: semInscricao });
});
