import { describe, expect, it } from 'vitest'
import {
  calcularIndicadores,
  diasUteisDoMes,
  metasSemanais,
  ordenarRanking,
  progressoDias,
  realizadoAteDiaUtil,
  serieAcumulada,
  situacao,
  variacao,
  type LinhaRanking,
} from './metricas'
import { hojeISO, inicioDaSemana, mesAtual, somarMeses, fimDoMes } from './datas'

describe('calendário', () => {
  it('dezembro/2026 tem 23 dias úteis (seg–sex)', () => {
    expect(diasUteisDoMes('2026-12-01')).toHaveLength(23)
  })
  it('feriado e sábado são considerados', () => {
    expect(diasUteisDoMes('2026-12-01', { trabalhaSabado: false, feriados: ['2026-12-25'] })).toHaveLength(22)
    // sábados de dez/2026: 5, 12, 19, 26
    expect(diasUteisDoMes('2026-12-01', { trabalhaSabado: true, feriados: [] })).toHaveLength(27)
  })
  it('progresso: hoje não conta como decorrido', () => {
    const u = diasUteisDoMes('2026-12-01')
    const p = progressoDias(u, '2026-12-03') // 1 e 2 decorridos
    expect(p).toMatchObject({ total: 23, decorridos: 2, restantes: 21 })
  })
  it('mês encerrado: restantes = 0', () => {
    const u = diasUteisDoMes('2026-11-01')
    expect(progressoDias(u, '2026-12-02').restantes).toBe(0)
  })
  it('hoje no fuso de Fortaleza', () => {
    // 01:00 UTC de 02/12 ainda é 01/12 em UTC-3
    expect(hojeISO(new Date('2026-12-02T01:00:00Z'))).toBe('2026-12-01')
    expect(mesAtual(new Date('2026-12-01T02:00:00Z'))).toBe('2026-11-01')
  })
  it('utilitários de mês e semana', () => {
    expect(somarMeses('2026-01-01', -1)).toBe('2025-12-01')
    expect(fimDoMes('2028-02-01')).toBe('2028-02-29')
    expect(inicioDaSemana('2026-12-06')).toBe('2026-11-30') // domingo -> segunda anterior
  })
})

describe('indicadores', () => {
  const dias = { total: 20, decorridos: 10, restantes: 10, idealCorrido: 0.5 }

  it('atingimento, gap, necessário/dia e projeção', () => {
    const i = calcularIndicadores(100_000, 40_000, dias)
    expect(i.atingimento).toBeCloseTo(0.4)
    expect(i.gap).toBe(60_000)
    expect(i.necessarioPorDia).toBe(6_000)
    expect(i.projecao).toBe(80_000)
    expect(i.projecaoPct).toBeCloseTo(0.8)
    expect(i.metaAcumuladaIdeal).toBe(50_000)
    expect(i.desvioRitmo).toBe(-10_000)
    expect(i.metaDiaria).toBe(5_000)
    expect(situacao(i)).toBe('critica')
  })

  it('meta batida: gap zero e excedente', () => {
    const i = calcularIndicadores(100, 130, dias)
    expect(i.gap).toBe(0)
    expect(i.excedente).toBe(30)
    expect(situacao(i)).toBe('atingida')
  })

  it('sem meta não divide por zero', () => {
    const i = calcularIndicadores(0, 500, dias)
    expect(i.atingimento).toBeNull()
    expect(i.projecaoPct).toBeNull()
    expect(situacao(i)).toBe('sem-meta')
  })

  it('primeiro dia útil: sem base para projeção', () => {
    const i = calcularIndicadores(1000, 100, { total: 20, decorridos: 0, restantes: 20, idealCorrido: 0 })
    expect(i.projecao).toBeNull()
    expect(i.necessarioPorDia).toBe(45)
  })

  it('mês encerrado: projeção = realizado e sem necessidade diária', () => {
    const i = calcularIndicadores(1000, 900, { total: 20, decorridos: 20, restantes: 0, idealCorrido: 1 })
    expect(i.projecao).toBe(900)
    expect(i.necessarioPorDia).toBeNull()
  })

  it('situação "atenção" entre 90% e 100% da projeção', () => {
    const i = calcularIndicadores(100, 47, dias) // projeção 94
    expect(situacao(i)).toBe('atencao')
  })
})

describe('séries', () => {
  const mes = '2026-12-01'
  const uteis = diasUteisDoMes(mes)
  const serie = new Map([
    ['2026-12-01', 1000],
    ['2026-12-02', 3000],
    ['2026-12-03', 500], // hoje (parcial)
  ])

  it('acumulado, meta ideal e projeção', () => {
    const pts = serieAcumulada(mes, uteis, serie, 23_000, '2026-12-03')
    expect(pts).toHaveLength(31)
    expect(pts[1].realizadoAcum).toBe(4000)
    expect(pts[2].realizadoAcum).toBe(4500)
    expect(pts[3].realizadoAcum).toBeNull() // futuro
    expect(pts[0].metaAcum).toBe(1000)
    expect(pts.at(-1)!.metaAcum).toBeCloseTo(23_000)
    // ritmo = 4000/2 = 2000 por dia útil; restam 20 dias úteis após hoje
    expect(pts.at(-1)!.projecaoAcum).toBeCloseTo(4500 + 20 * 2000)
  })

  it('metas semanais somam a meta mensal', () => {
    const s = metasSemanais(mes, uteis, 23_000, serie)
    expect(s.reduce((t, x) => t + x.meta, 0)).toBeCloseTo(23_000)
    expect(s[0]).toMatchObject({ inicio: '2026-11-30', diasUteis: 4, realizado: 4500 })
  })

  it('comparativo com mês anterior até o mesmo dia útil', () => {
    const nov = '2026-11-01'
    const uNov = diasUteisDoMes(nov) // começa seg 02/11
    const sNov = new Map([
      ['2026-11-02', 100],
      ['2026-11-03', 200],
      ['2026-11-04', 400],
    ])
    expect(realizadoAteDiaUtil(uNov, sNov, nov, 2)).toBe(300)
    expect(realizadoAteDiaUtil(uNov, sNov, nov, 0)).toBe(0)
    expect(realizadoAteDiaUtil(uNov, sNov, nov, 99)).toBe(700)
  })

  it('variação', () => {
    expect(variacao(110, 100)).toBeCloseTo(0.1)
    expect(variacao(0, 0)).toBe(0)
    expect(variacao(10, 0)).toBeNull()
  })
})

describe('ranking', () => {
  const l = (id: string, realizado: number, meta: number, evolucao: number | null): LinhaRanking => ({
    id, nome: id, meta, realizado, atingimento: meta ? realizado / meta : null, gap: Math.max(0, meta - realizado), projecaoPct: null, evolucao,
  })
  const linhas = [l('Ana', 50, 100, 0.2), l('Bia', 80, 200, -0.1), l('Caio', 30, 20, null)]

  it('ordena por critério', () => {
    expect(ordenarRanking(linhas, 'faturamento').map((x) => x.id)).toEqual(['Bia', 'Ana', 'Caio'])
    expect(ordenarRanking(linhas, 'atingimento').map((x) => x.id)).toEqual(['Caio', 'Ana', 'Bia'])
    expect(ordenarRanking(linhas, 'gap').map((x) => x.id)).toEqual(['Bia', 'Ana', 'Caio'])
    expect(ordenarRanking(linhas, 'evolucao').map((x) => x.id)).toEqual(['Ana', 'Bia', 'Caio'])
  })
})
