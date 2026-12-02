-- Funções de trigger não precisam ser chamáveis pela API (/rest/v1/rpc/...).
revoke execute on function
  public.tg_auditoria(), public.tg_auth_somente_convite(), public.tg_autoria_admin(),
  public.tg_profiles_desativado(), public.tg_profiles_regras(), public.tg_registros_regras(),
  public.tg_updated_at()
from authenticated, anon, public;
