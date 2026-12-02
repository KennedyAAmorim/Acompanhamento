import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../services/api'
import { useAuth } from '../auth/AuthProvider'
import { type ISODate, type Mes, fimDoMes, hojeISO, mesDe, somarMeses } from '../lib/datas'
import {
  type CalendarioCfg,
  type Indicadores,
  type ProgressoDias,
  type SerieDiaria,
  calcularIndicadores,
  diasUteisDoMes,
  metasSemanais,
  progressoDias,
  realizadoAteDiaUtil,
  serieAcumulada,
  somaSerie,
  variacao,
} from '../lib/metricas'
import type { Categoria, Meta, Perfil, Periodo, VendaDiaria } from '../lib/tipos'

const MIN = 60_000

export function useCategorias() {
  const { perfil } = useAuth()
  return useQuery({ queryKey: ['categorias'], queryFn: api.categorias, enabled: !!perfil, staleTime: 10 * MIN })
}
export function useEquipes() {
  const { perfil } = useAuth()
  return useQuery({ queryKey: ['equipes'], queryFn: api.equipes, enabled: !!perfil, staleTime: 10 * MIN })
}
export function usePerfis() {
  const { perfil, isAdmin } = useAuth()
  return useQuery({ queryKey: ['perfis'], queryFn: api.perfis, enabled: !!perfil && isAdmin, staleTime: 2 * MIN })
}
export function usePeriodos(de: Mes, ate: Mes) {
  const { perfil } = useAuth()
  return useQuery({ queryKey: ['periodos', de, ate], queryFn: () => api.periodos(de, ate), enabled: !!perfil, staleTime: 5 * MIN })
}
export function useMetas(de: Mes, ate: Mes) {
  const { perfil } = useAuth()
  return useQuery({ queryKey: ['metas', de, ate], queryFn: () => api.metas(de, ate), enabled: !!perfil, staleTime: 2 * MIN })
}
export function useVendas(de: ISODate, ate: ISODate) {
  const { perfil } = useAuth()
  return useQuery({ queryKey: ['vendas', de, ate], queryFn: () => api.vendasDiarias(de, ate), enabled: !!perfil, staleTime: MIN })
}

export function calendarioDe(mes: Mes, periodos: Periodo[] | undefined): CalendarioCfg & { fechado: boolean } {
  const p = periodos?.find((x) => x.mes === mes)
  return { trabalhaSabado: p?.trabalha_sabado ?? false, feriados: p?.feriados ?? [], fechado: p?.fechado ?? false }
}

export interface FiltrosPainel {
  mes: Mes
  vendedorId?: string
  equipeId?: string
  categoriaId?: string
  /** meses de histórico para a evolução mensal (inclui o mês atual) */
  historico?: number
}

export interface LinhaVendedor {
  perfil: Perfil
  ind: Indicadores
  serie: SerieDiaria
  anteriorMTD: number
  evolucao: number | null
  ultimaAtualizacao: string | null
  qtdRegistros: number
}

export interface Painel {
  mes: Mes
  hoje: ISODate
  uteis: ISODate[]
  dias: ProgressoDias
  fechado: boolean
  vendedores: LinhaVendedor[]
  equipe: {
    ind: Indicadores
    serie: SerieDiaria
    acumulada: ReturnType<typeof serieAcumulada>
    semanas: ReturnType<typeof metasSemanais>
    anteriorMTD: number
    anteriorTotal: number
    evolucao: number | null
    metaExplicita: boolean
  }
  mensal: { mes: Mes; meta: number; realizado: number }[]
  porCategoria: { categoria: Categoria | null; realizado: number; meta: number }[]
  ultimaAtualizacao: string | null
}

/** Reúne todos os dados do painel e calcula os indicadores. */
export function usePainel(f: FiltrosPainel) {
  const { perfil, isAdmin } = useAuth()
  const historico = f.historico ?? 6
  const mesIni = somarMeses(f.mes, -(historico - 1))
  const fim = fimDoMes(f.mes)

  const perfis = usePerfis()
  const periodos = usePeriodos(mesIni, f.mes)
  const metas = useMetas(mesIni, f.mes)
  const vendas = useVendas(mesIni, fim)
  const categorias = useCategorias()

  const queries = [periodos, metas, vendas, categorias, ...(isAdmin ? [perfis] : [])]
  const carregando = queries.some((q) => q.isPending)
  const erro = queries.find((q) => q.error)?.error ?? null
  const atualizando = queries.some((q) => q.isFetching)

  const painel = useMemo<Painel | null>(() => {
    if (carregando || erro || !perfil) return null
    const lista: Perfil[] = isAdmin ? perfis.data ?? [] : [perfil]
    return montarPainel({
      mes: f.mes,
      hoje: hojeISO(),
      perfis: lista,
      periodos: periodos.data ?? [],
      metas: metas.data ?? [],
      vendas: vendas.data ?? [],
      categorias: categorias.data ?? [],
      filtros: f,
      historico,
      somenteProprio: !isAdmin,
    })
  }, [carregando, erro, perfil, isAdmin, perfis.data, periodos.data, metas.data, vendas.data, categorias.data, f, historico])

  return { painel, carregando, erro, atualizando }
}

export function montarPainel(a: {
  mes: Mes
  hoje: ISODate
  perfis: Perfil[]
  periodos: Periodo[]
  metas: Meta[]
  vendas: VendaDiaria[]
  categorias: Categoria[]
  filtros: FiltrosPainel
  historico: number
  somenteProprio: boolean
}): Painel {
  const { mes, hoje, filtros } = a
  const cal = calendarioDe(mes, a.periodos)
  const uteis = diasUteisDoMes(mes, cal)
  const dias = progressoDias(uteis, hoje)
  const mesAnt = somarMeses(mes, -1)
  const uteisAnt = diasUteisDoMes(mesAnt, calendarioDe(mesAnt, a.periodos))
  const catId = filtros.categoriaId

  // quem entra no painel
  const idsComDados = new Set<string>()
  for (const v of a.vendas) if (mesDe(v.data) === mes) idsComDados.add(v.vendedor_id)
  for (const m of a.metas) if (m.mes === mes && m.profile_id) idsComDados.add(m.profile_id)
  let pessoas = a.perfis.filter((p) => (p.papel === 'vendedor' && p.ativo) || idsComDados.has(p.id))
  if (a.somenteProprio) pessoas = a.perfis
  if (filtros.equipeId) pessoas = pessoas.filter((p) => p.equipe_id === filtros.equipeId)
  if (filtros.vendedorId) pessoas = pessoas.filter((p) => p.id === filtros.vendedorId)
  const ids = new Set(pessoas.map((p) => p.id))

  const vendasFiltradas = a.vendas.filter((v) => ids.has(v.vendedor_id) && (!catId || v.categoria_id === catId))

  const metaDe = (m: Mes, pid: string) =>
    a.metas
      .filter((x) => x.mes === m && x.profile_id === pid && (catId ? x.categoria_id === catId : x.categoria_id === null))
      .reduce((t, x) => t + x.valor, 0)

  const serieDe = (pid: string | null, m: Mes): SerieDiaria => {
    const s: SerieDiaria = new Map()
    const ini = m
    const f2 = fimDoMes(m)
    for (const v of vendasFiltradas) {
      if (v.data < ini || v.data > f2) continue
      if (pid && v.vendedor_id !== pid) continue
      s.set(v.data, (s.get(v.data) ?? 0) + v.valor_liquido)
    }
    return s
  }

  const vendedores: LinhaVendedor[] = pessoas.map((p) => {
    const serie = serieDe(p.id, mes)
    const realizado = somaSerie(serie)
    const ind = calcularIndicadores(metaDe(mes, p.id), realizado, dias)
    const anteriorMTD = realizadoAteDiaUtil(uteisAnt, serieDe(p.id, mesAnt), mesAnt, dias.decorridos)
    const minhas = a.vendas.filter((v) => v.vendedor_id === p.id && mesDe(v.data) === mes)
    const ultima = minhas.reduce<string | null>((u, v) => (!u || v.ultima_atualizacao > u ? v.ultima_atualizacao : u), null)
    return {
      perfil: p,
      ind,
      serie,
      anteriorMTD,
      // compara só dias úteis completos (o dia de hoje ainda está em andamento)
      evolucao: dias.decorridos === 0 ? null : variacao(realizado - (dias.restantes ? serie.get(hoje) ?? 0 : 0), anteriorMTD),
      ultimaAtualizacao: ultima,
      qtdRegistros: minhas.reduce((t, v) => t + v.qtd_registros, 0),
    }
  })

  // meta da equipe: explícita (sem vendedor) quando não há filtro de pessoa; senão soma das individuais
  const metaEquipeExplicita = a.metas.find((x) => x.mes === mes && x.profile_id === null && (catId ? x.categoria_id === catId : x.categoria_id === null))
  const usarExplicita = !!metaEquipeExplicita && !filtros.vendedorId && !filtros.equipeId && !a.somenteProprio
  const metaEquipe = usarExplicita ? metaEquipeExplicita!.valor : vendedores.reduce((t, v) => t + v.ind.meta, 0)

  const serieEquipe = serieDe(null, mes)
  const indEquipe = calcularIndicadores(metaEquipe, somaSerie(serieEquipe), dias)
  const anteriorSerie = serieDe(null, mesAnt)
  const anteriorMTD = realizadoAteDiaUtil(uteisAnt, anteriorSerie, mesAnt, dias.decorridos)
  // comparação justa: dias úteis completos (sem o dia de hoje, ainda em andamento)
  const realizadoComparavel = dias.restantes ? indEquipe.realizado - (serieEquipe.get(hoje) ?? 0) : indEquipe.realizado

  const mensal = Array.from({ length: a.historico }, (_, i) => somarMeses(mes, i - a.historico + 1)).map((m) => {
    const metaM = (() => {
      const exp = a.metas.find((x) => x.mes === m && x.profile_id === null && (catId ? x.categoria_id === catId : x.categoria_id === null))
      if (exp && usarExplicita) return exp.valor
      return pessoas.reduce((t, p) => t + metaDe(m, p.id), 0)
    })()
    return { mes: m, meta: metaM, realizado: somaSerie(serieDe(null, m)) }
  })

  const porCategoria = [...a.categorias.filter((c) => c.ativo), null].map((c) => {
    const realizado = a.vendas
      .filter((v) => ids.has(v.vendedor_id) && mesDe(v.data) === mes && (c ? v.categoria_id === c.id : v.categoria_id === null))
      .reduce((t, v) => t + v.valor_liquido, 0)
    const meta = c
      ? a.metas.filter((x) => x.mes === mes && x.categoria_id === c.id && x.profile_id && ids.has(x.profile_id)).reduce((t, x) => t + x.valor, 0)
      : 0
    return { categoria: c, realizado, meta }
  }).filter((x) => x.categoria || x.realizado !== 0)

  return {
    mes,
    hoje,
    uteis,
    dias,
    fechado: cal.fechado,
    vendedores,
    equipe: {
      ind: indEquipe,
      serie: serieEquipe,
      acumulada: serieAcumulada(mes, uteis, serieEquipe, metaEquipe, hoje),
      semanas: metasSemanais(mes, uteis, metaEquipe, serieEquipe),
      anteriorMTD,
      anteriorTotal: somaSerie(anteriorSerie),
      evolucao: dias.decorridos === 0 ? null : variacao(realizadoComparavel, anteriorMTD),
      metaExplicita: usarExplicita,
    },
    mensal,
    porCategoria,
    ultimaAtualizacao: vendedores.reduce<string | null>((u, v) => (v.ultimaAtualizacao && (!u || v.ultimaAtualizacao > u) ? v.ultimaAtualizacao : u), null),
  }
}

