/** Lista de e-mails autorizados. Deve coincidir com a função SQL public.sim_autorizado(). */
export const EMAILS_AUTORIZADOS = ['brunofreitasbm@gmail.com', 'isabella.vgoncalves@gmail.com']

export const emailAutorizado = (email: string | null | undefined) =>
  !!email && EMAILS_AUTORIZADOS.includes(email.trim().toLowerCase())

/** Operador: papel em app_metadata (só o admin do Supabase altera). Só enxerga a tela de lançamento. */
export const ehOperador = (user: { app_metadata?: Record<string, unknown> } | null | undefined) =>
  user?.app_metadata?.papel === 'operador'
