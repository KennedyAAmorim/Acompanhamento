import { describe, expect, it } from 'vitest'
import { montarPainel } from './dados'
import type { Perfil, VendaDiaria, Meta } from '../lib/tipos'

const perfil = (id: string, papel: 'admin' | 'vendedor' = 'vendedor', ativo = true, equipe: string | null = 'e1'): Perfil => ({
  id, user_id: id, nome: id.toUpperCase(), email: `${id}@x.com`, papel, equipe_id: equipe, ativo, ultimo_acesso_em: null, created_at: '', updated_at: '',
})
const venda = (vendedor_id: string, data: string, v: number, categoria_id: string | null = null): VendaDiaria => ({
  vendedor_id, data, categoria_id, valor_liquido: v, valor_vendas: v, valor_devolucoes: 0, qtd_registros: 1, ultima_atualizacao: `${data}T12:00:00Z`,
})
const meta = (mes: string, profile_id: string | null, valor: number, categoria_id: string | null = null): Meta => ({ id: `${mes}${profile_id}${categoria_id}`, mes, profile_id, categoria_id, valor, updated_at: '' })

const base = {
  mes: '2026-12-01',
  hoje: '2026-12-03',
  perfis: [perfil('adm', 'admin'), perfil('ana'), perfil('bia', 'vendedor', true, 'e2'), perfil('ex', 'vendedor', false)],
  periodos: [],
  categorias: [{ id: 'c1', nome: 'Nestlé', cor: null, ordem: 1, ativo: true }],
  metas: [meta('2026-12-01', 'ana', 23000), meta('2026-12-01', 'bia', 46000), meta('2026-11-01', 'ana', 10000)],
  vendas: [
    venda('ana', '2026-12-01', 1000, 'c1'),
    venda('ana', '2026-12-02', 1000),
    venda('bia', '2026-12-01', 4000),
    venda('ana', '2026-11-02', 500),
    venda('ana', '2026-11-03', 1500),
  ],
  historico: 3,
  somenteProprio: false,
}

describe('montarPainel', () => {
  it('consolida a equipe somando metas individuais', () => {
    const p = montarPainel({ ...base, filtros: { mes: '2026-12-01' } })
    expect(p.vendedores.map((v) => v.perfil.id).sort()).toEqual(['ana', 'bia']) // inativo sem dados e admin ficam fora
    expect(p.equipe.ind.meta).toBe(69000)
    expect(p.equipe.ind.realizado).toBe(6000)
    expect(p.equipe.metaExplicita).toBe(false)
    expect(p.dias).toMatchObject({ total: 23, decorridos: 2 })
    // mês anterior até 2 dias úteis: 500 + 1500
    expect(p.equipe.anteriorMTD).toBe(2000)
    expect(p.equipe.evolucao).toBeCloseTo(2)
    expect(p.mensal.map((m) => m.realizado)).toEqual([0, 2000, 6000])
  })

  it('usa a meta explícita da equipe quando existe', () => {
    const p = montarPainel({ ...base, metas: [...base.metas, meta('2026-12-01', null, 100000)], filtros: { mes: '2026-12-01' } })
    expect(p.equipe.ind.meta).toBe(100000)
    expect(p.equipe.metaExplicita).toBe(true)
  })

  it('filtra por vendedor, equipe e categoria', () => {
    expect(montarPainel({ ...base, filtros: { mes: '2026-12-01', vendedorId: 'bia' } }).equipe.ind.realizado).toBe(4000)
    expect(montarPainel({ ...base, filtros: { mes: '2026-12-01', equipeId: 'e1' } }).vendedores.map((v) => v.perfil.id)).toEqual(['ana'])
    expect(montarPainel({ ...base, filtros: { mes: '2026-12-01', categoriaId: 'c1' } }).equipe.ind.realizado).toBe(1000)
  })

  it('indicadores individuais', () => {
    const p = montarPainel({ ...base, filtros: { mes: '2026-12-01' } })
    const ana = p.vendedores.find((v) => v.perfil.id === 'ana')!
    expect(ana.ind.realizado).toBe(2000)
    expect(ana.ind.projecao).toBe(23000) // 2000/2*23
    expect(ana.ind.gap).toBe(21000)
    expect(ana.ultimaAtualizacao).toBe('2026-12-02T12:00:00Z')
  })
})
