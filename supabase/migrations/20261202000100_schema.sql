-- =====================================================================
-- Mesa KA · Performance — esquema principal
-- Postgres 15+ (Supabase). Toda regra de acesso é garantida aqui (RLS),
-- não na interface.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
do $$ begin
  create type public.papel as enum ('admin', 'vendedor');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- Equipes
-- ---------------------------------------------------------------------
create table if not exists public.equipes (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null unique check (char_length(btrim(nome)) between 1 and 80),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Perfis (um por pessoa; user_id é preenchido quando o convite é aceito)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid unique references auth.users(id) on delete set null,
  nome             text not null check (char_length(btrim(nome)) between 2 and 120),
  email            text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  papel            public.papel not null default 'vendedor',
  equipe_id        uuid references public.equipes(id) on delete set null,
  ativo            boolean not null default true,
  ultimo_acesso_em timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists profiles_email_uq on public.profiles (lower(email)) where email is not null;
create index if not exists profiles_equipe_idx on public.profiles (equipe_id);

-- ---------------------------------------------------------------------
-- Categorias / unidades de negócio (configuráveis pelo admin)
-- ---------------------------------------------------------------------
create table if not exists public.categorias (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (char_length(btrim(nome)) between 1 and 60),
  cor         text check (cor is null or cor ~ '^#[0-9A-Fa-f]{6}$'),
  ordem       int not null default 0,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists categorias_nome_uq on public.categorias (lower(nome));

-- ---------------------------------------------------------------------
-- Períodos de apuração (mês) e calendário de dias úteis
-- ---------------------------------------------------------------------
create table if not exists public.periodos (
  mes              date primary key check (extract(day from mes) = 1),
  trabalha_sabado  boolean not null default false,
  feriados         date[] not null default '{}',
  fechado          boolean not null default false,
  observacao       text check (observacao is null or char_length(observacao) <= 300),
  updated_at       timestamptz not null default now(),
  updated_by       uuid references public.profiles(id) on delete set null
);

-- ---------------------------------------------------------------------
-- Metas (profile_id nulo = meta da equipe; categoria_id nulo = total)
-- ---------------------------------------------------------------------
create table if not exists public.metas (
  id            uuid primary key default gen_random_uuid(),
  mes           date not null check (extract(day from mes) = 1),
  profile_id    uuid references public.profiles(id) on delete cascade,
  categoria_id  uuid references public.categorias(id) on delete cascade,
  valor         numeric(14,2) not null check (valor >= 0 and valor < 1000000000),
  created_by    uuid references public.profiles(id) on delete set null,
  updated_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint metas_unicas unique nulls not distinct (mes, profile_id, categoria_id)
);
create index if not exists metas_mes_idx on public.metas (mes);

-- ---------------------------------------------------------------------
-- Registros de performance (lançados pelo vendedor ou pelo admin)
-- O id é gerado no cliente: reenvio do mesmo formulário não duplica.
-- ---------------------------------------------------------------------
create table if not exists public.registros (
  id            uuid primary key default gen_random_uuid(),
  vendedor_id   uuid not null references public.profiles(id) on delete restrict,
  data          date not null,
  tipo          text not null default 'venda' check (tipo in ('venda', 'devolucao')),
  descricao     text not null check (char_length(btrim(descricao)) between 1 and 200),
  cliente       text check (cliente is null or char_length(cliente) <= 120),
  categoria_id  uuid references public.categorias(id) on delete set null,
  valor         numeric(14,2) not null check (valor > 0 and valor < 100000000),
  observacoes   text check (observacoes is null or char_length(observacoes) <= 1000),
  created_by    uuid references public.profiles(id) on delete set null,
  updated_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index if not exists registros_vendedor_data_idx on public.registros (vendedor_id, data) where deleted_at is null;
create index if not exists registros_data_idx on public.registros (data) where deleted_at is null;

-- ---------------------------------------------------------------------
-- Convites e redefinições de acesso (token guardado só como hash)
-- ---------------------------------------------------------------------
create table if not exists public.convites (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  tipo         text not null default 'acesso' check (tipo in ('acesso', 'redefinicao')),
  token_hash   text not null unique,
  expira_em    timestamptz not null,
  usado_em     timestamptz,
  revogado_em  timestamptz,
  criado_por   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists convites_profile_idx on public.convites (profile_id);

-- ---------------------------------------------------------------------
-- Auditoria
-- ---------------------------------------------------------------------
create table if not exists public.auditoria (
  id          bigint generated always as identity primary key,
  ocorrido_em timestamptz not null default now(),
  ator_id     uuid,           -- profile do usuário (null = sistema)
  ator_nome   text,
  tabela      text not null,
  registro_id text,
  operacao    text not null,  -- INSERT | UPDATE | DELETE | ação nomeada
  antes       jsonb,
  depois      jsonb
);
create index if not exists auditoria_data_idx on public.auditoria (ocorrido_em desc);
create index if not exists auditoria_tabela_idx on public.auditoria (tabela, registro_id);
