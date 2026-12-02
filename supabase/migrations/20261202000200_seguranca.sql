-- =====================================================================
-- Funções de identidade, triggers de integridade/auditoria e RLS
-- =====================================================================

-- ---------------------------------------------------------------------
-- Identidade do usuário logado
-- ---------------------------------------------------------------------
create or replace function public.meu_profile_id()
returns uuid language sql stable security definer set search_path = public as $$
  select p.id from public.profiles p
  where p.user_id = auth.uid() and p.ativo
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = auth.uid() and p.ativo and p.papel = 'admin'
  )
$$;

create or replace function public.hoje_local()
returns date language sql stable set search_path = public as $$
  select (now() at time zone 'America/Fortaleza')::date
$$;

-- ---------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------
create or replace function public.tg_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['equipes','profiles','categorias','periodos','metas','registros'] loop
    execute format('drop trigger if exists %I on public.%I', 'tg_' || t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.tg_updated_at()', 'tg_' || t || '_updated_at', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Auditoria genérica
-- ---------------------------------------------------------------------
create or replace function public.tg_auditoria()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_ator uuid := public.meu_profile_id();
  v_nome text;
  v_antes jsonb;
  v_depois jsonb;
  v_id text;
begin
  if v_ator is not null then
    select nome into v_nome from public.profiles where id = v_ator;
  end if;
  if tg_op in ('UPDATE','DELETE') then v_antes := to_jsonb(old) - 'token_hash'; end if;
  if tg_op in ('INSERT','UPDATE') then v_depois := to_jsonb(new) - 'token_hash'; end if;
  -- ignora atualizações que só mexem em updated_at/ultimo_acesso_em
  if tg_op = 'UPDATE' and (v_antes - 'updated_at' - 'ultimo_acesso_em') = (v_depois - 'updated_at' - 'ultimo_acesso_em') then
    return new;
  end if;
  v_id := coalesce(v_depois->>'id', v_antes->>'id', v_depois->>'mes', v_antes->>'mes');
  insert into public.auditoria (ator_id, ator_nome, tabela, registro_id, operacao, antes, depois)
  values (v_ator, v_nome, tg_table_name, v_id, tg_op, v_antes, v_depois);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['equipes','profiles','categorias','periodos','metas','registros','convites'] loop
    execute format('drop trigger if exists %I on public.%I', 'tg_' || t || '_auditoria', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.tg_auditoria()', 'tg_' || t || '_auditoria', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Registros: autoria forçada no servidor + regras de negócio
-- ---------------------------------------------------------------------
create or replace function public.tg_registros_regras()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_ator uuid := public.meu_profile_id();
  v_admin boolean := public.is_admin();
  v_fechado boolean;
begin
  -- chamadas de serviço (sem usuário) passam; usuários comuns seguem as regras
  if auth.uid() is null then
    return new;
  end if;
  if v_ator is null then
    raise exception 'Usuário sem perfil ativo' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    new.created_by := v_ator;
    new.updated_by := v_ator;
    new.created_at := now();
    new.updated_at := now();
    new.deleted_at := null;
  else
    -- autoria e criação são imutáveis
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_by := v_ator;
    if not v_admin and new.vendedor_id <> old.vendedor_id then
      raise exception 'Não é permitido transferir o registro para outro vendedor' using errcode = '42501';
    end if;
  end if;

  if new.data > public.hoje_local() + 1 then
    raise exception 'A data do registro não pode estar no futuro' using errcode = '22023';
  end if;
  if new.data < date '2000-01-01' then
    raise exception 'Data inválida' using errcode = '22023';
  end if;

  if not v_admin then
    select fechado into v_fechado from public.periodos where mes = date_trunc('month', new.data)::date;
    if coalesce(v_fechado, false) then
      raise exception 'O período deste registro está fechado. Fale com o supervisor.' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' then
      select fechado into v_fechado from public.periodos where mes = date_trunc('month', old.data)::date;
      if coalesce(v_fechado, false) then
        raise exception 'O período deste registro está fechado. Fale com o supervisor.' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists tg_registros_regras on public.registros;
create trigger tg_registros_regras before insert or update on public.registros
  for each row execute function public.tg_registros_regras();

-- ---------------------------------------------------------------------
-- Metas / períodos: autoria
-- ---------------------------------------------------------------------
create or replace function public.tg_autoria_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name = 'metas' then
    if tg_op = 'INSERT' then new.created_by := public.meu_profile_id(); end if;
    new.updated_by := public.meu_profile_id();
  elsif tg_table_name = 'periodos' then
    new.updated_by := public.meu_profile_id();
  end if;
  return new;
end $$;

drop trigger if exists tg_metas_autoria on public.metas;
create trigger tg_metas_autoria before insert or update on public.metas
  for each row execute function public.tg_autoria_admin();
drop trigger if exists tg_periodos_autoria on public.periodos;
create trigger tg_periodos_autoria before insert or update on public.periodos
  for each row execute function public.tg_autoria_admin();

-- ---------------------------------------------------------------------
-- Profiles: protege o último administrador e campos sensíveis
-- ---------------------------------------------------------------------
create or replace function public.tg_profiles_regras()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    -- user_id só é vinculado pelo fluxo de convite (serviço)
    if auth.uid() is not null and new.user_id is distinct from old.user_id then
      raise exception 'O vínculo de login não pode ser alterado manualmente' using errcode = '42501';
    end if;
    if old.papel = 'admin' and old.ativo and (new.papel <> 'admin' or not new.ativo) then
      if not exists (select 1 from public.profiles where papel = 'admin' and ativo and id <> old.id) then
        raise exception 'É necessário manter ao menos um administrador ativo' using errcode = '42501';
      end if;
    end if;
  end if;
  if new.email is not null then new.email := lower(btrim(new.email)); end if;
  new.nome := btrim(new.nome);
  return new;
end $$;

drop trigger if exists tg_profiles_regras on public.profiles;
create trigger tg_profiles_regras before insert or update on public.profiles
  for each row execute function public.tg_profiles_regras();

-- desativar um usuário encerra as sessões dele imediatamente
create or replace function public.tg_profiles_desativado()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if old.ativo and not new.ativo and new.user_id is not null then
    begin
      delete from auth.sessions where user_id = new.user_id;
    exception when others then null;
    end;
  end if;
  return new;
end $$;

drop trigger if exists tg_profiles_desativado on public.profiles;
create trigger tg_profiles_desativado after update of ativo on public.profiles
  for each row execute function public.tg_profiles_desativado();

-- ---------------------------------------------------------------------
-- Bloqueia cadastro público: só entra quem veio por convite
-- (app_metadata só pode ser definido com a chave de serviço)
-- ---------------------------------------------------------------------
create or replace function public.tg_auth_somente_convite()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_app_meta_data->>'origem', '') <> 'convite' then
    raise exception 'Cadastro público desativado. O acesso é feito somente por convite.';
  end if;
  return new;
end $$;

drop trigger if exists tg_auth_somente_convite on auth.users;
create trigger tg_auth_somente_convite before insert on auth.users
  for each row execute function public.tg_auth_somente_convite();

-- =====================================================================
-- RPCs
-- =====================================================================

-- registra último acesso (único campo do próprio perfil que o vendedor altera)
create or replace function public.registrar_acesso()
returns void language sql security definer set search_path = public as $$
  update public.profiles set ultimo_acesso_em = now() where user_id = auth.uid() and ativo
$$;

-- gera link de convite / redefinição (somente admin). Retorna o token em claro
-- uma única vez; no banco fica apenas o hash.
create or replace function public.gerar_convite(p_profile uuid, p_tipo text default 'acesso', p_validade_horas int default 72)
returns table (token text, expira_em timestamptz)
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_token text;
  v_prof public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Somente o administrador pode gerar convites' using errcode = '42501';
  end if;
  if p_tipo not in ('acesso', 'redefinicao') then
    raise exception 'Tipo de convite inválido' using errcode = '22023';
  end if;
  if p_validade_horas < 1 or p_validade_horas > 720 then
    raise exception 'Validade deve ficar entre 1 hora e 30 dias' using errcode = '22023';
  end if;
  select * into v_prof from public.profiles where id = p_profile;
  if not found then raise exception 'Perfil não encontrado' using errcode = 'P0002'; end if;
  if not v_prof.ativo then raise exception 'Ative o usuário antes de gerar o convite' using errcode = '22023'; end if;
  if p_tipo = 'acesso' and v_prof.user_id is not null then
    raise exception 'Este usuário já possui acesso. Use "Redefinir acesso".' using errcode = '22023';
  end if;
  if p_tipo = 'redefinicao' and v_prof.user_id is null then
    raise exception 'Este usuário ainda não aceitou o convite' using errcode = '22023';
  end if;
  if v_prof.email is null then
    raise exception 'Cadastre o e-mail do usuário antes de gerar o convite' using errcode = '22023';
  end if;

  update public.convites c set revogado_em = now()
   where c.profile_id = p_profile and c.usado_em is null and c.revogado_em is null;

  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.convites (profile_id, tipo, token_hash, expira_em, criado_por)
  values (p_profile, p_tipo, encode(digest(v_token, 'sha256'), 'hex'), now() + make_interval(hours => p_validade_horas), public.meu_profile_id())
  returning convites.expira_em into expira_em;
  token := v_token;
  return next;
end $$;

create or replace function public.revogar_convites(p_profile uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Somente o administrador pode revogar convites' using errcode = '42501';
  end if;
  update public.convites set revogado_em = now()
   where profile_id = p_profile and usado_em is null and revogado_em is null;
end $$;

-- encerra todas as sessões de um usuário (admin) — controle de sessões
create or replace function public.encerrar_sessoes(p_profile uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
declare v_user uuid;
begin
  if not public.is_admin() then
    raise exception 'Somente o administrador pode encerrar sessões' using errcode = '42501';
  end if;
  select user_id into v_user from public.profiles where id = p_profile;
  if v_user is null then return; end if;
  delete from auth.sessions where user_id = v_user;
  insert into public.auditoria (ator_id, ator_nome, tabela, registro_id, operacao)
  select public.meu_profile_id(), (select nome from public.profiles where id = public.meu_profile_id()), 'profiles', p_profile::text, 'ENCERRAR_SESSOES';
end $$;

-- primeiro administrador: só pode ser chamado com acesso direto ao banco
-- (SQL editor / chave de serviço) e só enquanto não existir admin.
-- Se p_email for nulo, o próprio admin informa o e-mail ao aceitar o convite.
create or replace function public.bootstrap_admin(p_nome text, p_email text default null, p_validade_horas int default 48)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_token text;
begin
  if exists (select 1 from public.profiles where papel = 'admin') then
    raise exception 'Já existe um administrador';
  end if;
  insert into public.profiles (nome, email, papel) values (p_nome, p_email, 'admin') returning id into v_id;
  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.convites (profile_id, tipo, token_hash, expira_em)
  values (v_id, 'acesso', encode(digest(v_token, 'sha256'), 'hex'), now() + make_interval(hours => p_validade_horas));
  return v_token;
end $$;

-- =====================================================================
-- Views de leitura (security_invoker: respeitam a RLS de quem consulta)
-- =====================================================================
create or replace view public.v_vendas_diarias
with (security_invoker = true) as
select
  r.vendedor_id,
  r.data,
  r.categoria_id,
  sum(case when r.tipo = 'venda' then r.valor else -r.valor end)::numeric(14,2) as valor_liquido,
  sum(case when r.tipo = 'venda' then r.valor else 0 end)::numeric(14,2)      as valor_vendas,
  sum(case when r.tipo = 'devolucao' then r.valor else 0 end)::numeric(14,2)  as valor_devolucoes,
  count(*)::int                                                               as qtd_registros,
  max(r.updated_at)                                                           as ultima_atualizacao
from public.registros r
where r.deleted_at is null
group by r.vendedor_id, r.data, r.categoria_id;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.equipes    enable row level security;
alter table public.profiles   enable row level security;
alter table public.categorias enable row level security;
alter table public.periodos   enable row level security;
alter table public.metas      enable row level security;
alter table public.registros  enable row level security;
alter table public.convites   enable row level security;
alter table public.auditoria  enable row level security;

alter table public.registros force row level security;

-- equipes
drop policy if exists equipes_ler on public.equipes;
create policy equipes_ler on public.equipes for select to authenticated
  using (public.meu_profile_id() is not null);
drop policy if exists equipes_admin on public.equipes;
create policy equipes_admin on public.equipes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- profiles: admin vê todos; vendedor vê apenas o próprio
drop policy if exists profiles_ler on public.profiles;
create policy profiles_ler on public.profiles for select to authenticated
  using (public.is_admin() or (user_id = auth.uid() and ativo));
drop policy if exists profiles_admin_ins on public.profiles;
create policy profiles_admin_ins on public.profiles for insert to authenticated
  with check (public.is_admin());
drop policy if exists profiles_admin_upd on public.profiles;
create policy profiles_admin_upd on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
-- sem policy de DELETE: perfis são desativados, nunca apagados pelo app

-- categorias
drop policy if exists categorias_ler on public.categorias;
create policy categorias_ler on public.categorias for select to authenticated
  using (public.meu_profile_id() is not null);
drop policy if exists categorias_admin on public.categorias;
create policy categorias_admin on public.categorias for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- períodos
drop policy if exists periodos_ler on public.periodos;
create policy periodos_ler on public.periodos for select to authenticated
  using (public.meu_profile_id() is not null);
drop policy if exists periodos_admin on public.periodos;
create policy periodos_admin on public.periodos for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- metas: vendedor só lê a própria e a da equipe; só admin escreve
drop policy if exists metas_ler on public.metas;
create policy metas_ler on public.metas for select to authenticated
  using (public.is_admin() or (public.meu_profile_id() is not null and (profile_id = public.meu_profile_id() or profile_id is null)));
drop policy if exists metas_admin on public.metas;
create policy metas_admin on public.metas for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- registros
drop policy if exists registros_ler on public.registros;
create policy registros_ler on public.registros for select to authenticated
  using (public.is_admin() or vendedor_id = public.meu_profile_id());
drop policy if exists registros_inserir on public.registros;
create policy registros_inserir on public.registros for insert to authenticated
  with check (public.is_admin() or vendedor_id = public.meu_profile_id());
drop policy if exists registros_editar on public.registros;
create policy registros_editar on public.registros for update to authenticated
  using (public.is_admin() or (vendedor_id = public.meu_profile_id() and created_by = public.meu_profile_id()))
  with check (public.is_admin() or (vendedor_id = public.meu_profile_id() and created_by = public.meu_profile_id()));
-- sem DELETE: exclusão é lógica (deleted_at), preservando histórico e auditoria

-- convites: apenas admin lê (token nunca sai: só o hash existe)
drop policy if exists convites_admin on public.convites;
create policy convites_admin on public.convites for select to authenticated
  using (public.is_admin());

-- auditoria: apenas admin lê; ninguém escreve diretamente
drop policy if exists auditoria_admin on public.auditoria;
create policy auditoria_admin on public.auditoria for select to authenticated
  using (public.is_admin());

-- =====================================================================
-- Privilégios
-- =====================================================================
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon, public;

grant select, insert, update on public.equipes, public.profiles, public.categorias, public.periodos, public.metas, public.registros to authenticated;
grant delete on public.equipes, public.categorias, public.periodos, public.metas to authenticated;
grant select on public.convites, public.auditoria, public.v_vendas_diarias to authenticated;
revoke insert, update, delete on public.convites, public.auditoria from authenticated;
revoke delete on public.registros, public.profiles from authenticated;
-- coluna sensível: nem o admin lê o hash pela API
revoke select on public.convites from authenticated;
grant select (id, profile_id, tipo, expira_em, usado_em, revogado_em, criado_por, created_at) on public.convites to authenticated;

grant execute on function public.meu_profile_id(), public.is_admin(), public.hoje_local(),
  public.registrar_acesso(), public.gerar_convite(uuid, text, int), public.revogar_convites(uuid),
  public.encerrar_sessoes(uuid) to authenticated;
revoke execute on function public.bootstrap_admin(text, text, int) from authenticated;

-- =====================================================================
-- Tempo real
-- =====================================================================
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['registros','metas','profiles','periodos','categorias','equipes'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
