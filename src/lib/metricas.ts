/**
 * Cálculos comerciais. Funções puras — testadas em src/lib/metricas.test.ts.
 *
 * Convenções (documentadas em docs/CALCULOS.md):
 *  - Dias úteis: seg–sex (+ sábado se configurado), menos feriados do período.
 *  - Dias decorridos: dias úteis ANTERIORES a hoje (o dia de hoje ainda está em andamento).
 *  - Dias restantes: dias úteis de hoje até o fim do mês (inclui hoje, se útil).
 *  - Projeção linear: realizado ÷ dias decorridos × dias úteis do mês.
 */
import { type ISODate, type Mes, diaDaSemana, diasDoMes, inicioDaSemana, somarDias } from './datas'

export interface CalendarioCfg {
  trabalhaSabado: boolean
  feriados: ISODate[]
}

export const CALENDARIO_PADRAO: CalendarioCfg = { trabalhaSabado: false, feriados: [] }

export function diasUteisDoMes(mes: Mes, cfg: CalendarioCfg = CALENDARIO_PADRAO): ISODate[] {
  const fer = new Set(cfg.feriados)
  return diasDoMes(mes).filter((d) => {
    const dow = diaDaSemana(d)
    if (dow === 0) return false
    if (dow === 6 && !cfg.trabalhaSabado) return false
    return !fer.has(d)
  })
}

export interface ProgressoDias {
  total: number
  decorridos: number
  restantes: number
  /** fração do mês útil já percorrida (0–1) */
  idealCorrido: number
}

export function progressoDias(uteis: ISODate[], hoje: ISODate): ProgressoDias {
  const total = uteis.length
  const decorridos = uteis.filter((d) => d < hoje).length
  const restantes = total - decorridos
  return { total, decorridos, restantes, idealCorrido: total ? decorridos / total : 0 }
}

export interface Indicadores {
  meta: number
  realizado: number
  /** realizado/meta (0–n). null quando não há meta. */
  atingimento: number | null
  /** quanto falta para a meta (>= 0) */
  gap: number
  /** quanto passou da meta (>= 0) */
  excedente: number
  /** média por dia útil necessária daqui até o fim. null se não há dias restantes */
  necessarioPorDia: number | null
  /** média realizada por dia útil decorrido */
  mediaDiaria: number | null
  /** projeção de fechamento (R$). null sem base (nenhum dia útil decorrido) */
  projecao: number | null
  /** projeção ÷ meta */
  projecaoPct: number | null
  /** quanto deveria ter vendido até ontem para estar no ritmo */
  metaAcumuladaIdeal: number
  /** realizado − metaAcumuladaIdeal (positivo = adiantado) */
  desvioRitmo: number
  /** meta diária linear (meta ÷ dias úteis) */
  metaDiaria: number | null
}

export function calcularIndicadores(meta: number, realizado: number, dias: ProgressoDias): Indicadores {
  const m = Math.max(0, meta || 0)
  const r = realizado || 0
  const gap = Math.max(0, m - r)
  const fechado = dias.restantes === 0
  const projecao = fechado ? r : dias.decorridos > 0 ? (r / dias.decorridos) * dias.total : null
  const metaAcumuladaIdeal = dias.total ? (m * dias.decorridos) / dias.total : 0
  return {
    meta: m,
    realizado: r,
    atingimento: m > 0 ? r / m : null,
    gap,
    excedente: Math.max(0, r - m),
    necessarioPorDia: dias.restantes > 0 ? gap / dias.restantes : null,
    mediaDiaria: dias.decorridos > 0 ? r / dias.decorridos : null,
    projecao,
    projecaoPct: projecao != null && m > 0 ? projecao / m : null,
    metaAcumuladaIdeal,
    desvioRitmo: r - metaAcumuladaIdeal,
    metaDiaria: dias.total && m ? m / dias.total : null,
  }
}

/** Situação para cores e rótulos. */
export type Situacao = 'atingida' | 'no-ritmo' | 'atencao' | 'critica' | 'sem-meta'

export function situacao(ind: Indicadores): Situacao {
  if (ind.meta <= 0) return 'sem-meta'
  if (ind.realizado >= ind.meta) return 'atingida'
  const base = ind.projecaoPct ?? ind.atingimento ?? 0
  if (base >= 1) return 'no-ritmo'
  if (base >= 0.9) return 'atencao'
  return 'critica'
}

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  atingida: 'Meta batida',
  'no-ritmo': 'No ritmo',
  atencao: 'Atenção',
  critica: 'Abaixo do ritmo',
  'sem-meta': 'Sem meta',
}

/** Série diária -> mapa data => valor */
export type SerieDiaria = Map<ISODate, number>

export function somaSerie(s: SerieDiaria, ini?: ISODate, fim?: ISODate): number {
  let t = 0
  for (const [d, v] of s) if ((!ini || d >= ini) && (!fim || d <= fim)) t += v
  return t
}

/**
 * Pontos para o gráfico de evolução acumulada: realizado acumulado, meta ideal acumulada
 * e projeção linear até o fim do mês.
 */
export function serieAcumulada(mes: Mes, uteis: ISODate[], serie: SerieDiaria, meta: number, hoje: ISODate) {
  const dias = diasDoMes(mes)
  const uteisSet = new Set(uteis)
  const prog = progressoDias(uteis, hoje)
  const ritmo = prog.decorridos > 0 ? somaSerie(serie, mes, somarDias(hoje, -1)) / prog.decorridos : null
  let acum = 0
  let uteisAte = 0
  let projecao: number | null = null
  return dias.map((d) => {
    if (uteisSet.has(d)) uteisAte++
    const futuro = d > hoje
    if (!futuro) acum += serie.get(d) ?? 0
    // projeção parte do realizado até hoje e avança pelo ritmo médio nos dias úteis futuros
    if (d === hoje) projecao = acum
    else if (futuro && ritmo != null) projecao = (projecao ?? acum) + (uteisSet.has(d) ? ritmo : 0)
    return {
      data: d,
      diaUtil: uteisSet.has(d),
      realizadoDia: futuro ? null : serie.get(d) ?? 0,
      realizadoAcum: futuro ? null : acum,
      metaAcum: uteis.length ? (meta * uteisAte) / uteis.length : 0,
      projecaoAcum: d >= hoje && ritmo != null ? projecao : null,
    }
  })
}

/** Quebra a meta mensal por semana (proporcional aos dias úteis da semana). */
export function metasSemanais(mes: Mes, uteis: ISODate[], meta: number, serie: SerieDiaria) {
  const semanas = new Map<ISODate, ISODate[]>()
  for (const d of diasDoMes(mes)) {
    const s = inicioDaSemana(d)
    if (!semanas.has(s)) semanas.set(s, [])
    semanas.get(s)!.push(d)
  }
  const uteisSet = new Set(uteis)
  let i = 0
  return [...semanas.entries()].map(([inicio, ds]) => {
    i++
    const nUteis = ds.filter((d) => uteisSet.has(d)).length
    const metaSem = uteis.length ? (meta * nUteis) / uteis.length : 0
    const realizado = ds.reduce((t, d) => t + (serie.get(d) ?? 0), 0)
    return {
      semana: i,
      inicio,
      primeiro: ds[0],
      fim: ds[ds.length - 1],
      diasUteis: nUteis,
      meta: metaSem,
      realizado,
      atingimento: metaSem > 0 ? realizado / metaSem : null,
    }
  })
}

/**
 * Realizado do mês anterior até o mesmo número de dias úteis decorridos no mês atual
 * (comparação justa "mês até a data").
 */
export function realizadoAteDiaUtil(uteisAnterior: ISODate[], serieAnterior: SerieDiaria, mesAnterior: Mes, nDiasUteis: number): number {
  if (nDiasUteis <= 0) return 0
  if (nDiasUteis >= uteisAnterior.length) return somaSerie(serieAnterior, mesAnterior, diasDoMes(mesAnterior).at(-1))
  const corte = uteisAnterior[nDiasUteis - 1]
  return somaSerie(serieAnterior, mesAnterior, corte)
}

/** Variação percentual segura. */
export function variacao(atual: number, anterior: number): number | null {
  if (!anterior) return atual ? null : 0
  return atual / anterior - 1
}

export interface LinhaRanking {
  id: string
  nome: string
  meta: number
  realizado: number
  atingimento: number | null
  gap: number
  projecaoPct: number | null
  evolucao: number | null
}

export type CriterioRanking = 'faturamento' | 'atingimento' | 'evolucao' | 'gap' | 'desempenho'

export const ROTULO_CRITERIO: Record<CriterioRanking, string> = {
  faturamento: 'Maior faturamento',
  atingimento: 'Maior % de atingimento',
  evolucao: 'Maior evolução',
  gap: 'Maior gap',
  desempenho: 'Melhor desempenho (projeção)',
}

export function ordenarRanking(linhas: LinhaRanking[], criterio: CriterioRanking): LinhaRanking[] {
  const v = (n: number | null) => (n == null ? -Infinity : n)
  const chave: Record<CriterioRanking, (l: LinhaRanking) => number> = {
    faturamento: (l) => l.realizado,
    atingimento: (l) => v(l.atingimento),
    evolucao: (l) => v(l.evolucao),
    gap: (l) => l.gap,
    desempenho: (l) => v(l.projecaoPct ?? l.atingimento),
  }
  return [...linhas].sort((a, b) => chave[criterio](b) - chave[criterio](a) || a.nome.localeCompare(b.nome))
}
