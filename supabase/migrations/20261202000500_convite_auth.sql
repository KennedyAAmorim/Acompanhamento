-- O Supabase Auth grava app_metadata DEPOIS do insert em auth.users, então a
-- regra "somente convite" passa a verificar o convite em si: só é aceito um
-- login novo para um e-mail cujo perfil (ativo, ainda sem login) tem um convite
-- de acesso reservado nos últimos 5 minutos — reserva que só a Edge Function
-- "convite" faz (com a chave de serviço). Cadastro público continua bloqueado.
create or replace function public.tg_auth_somente_convite()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1
    from public.profiles p
    join public.convites c on c.profile_id = p.id
    where lower(p.email) = lower(new.email)
      and p.ativo
      and p.user_id is null
      and c.tipo = 'acesso'
      and c.revogado_em is null
      and c.usado_em is not null
      and c.usado_em > now() - interval '5 minutes'
      and c.expira_em > now() - interval '5 minutes'
  ) then
    raise exception 'Cadastro público desativado. O acesso é feito somente por convite.';
  end if;
  return new;
end $$;

revoke execute on function public.tg_auth_somente_convite() from authenticated, anon, public;
