import { describe, expect, it } from 'vitest'
import { parseValor, fmtBRL, iniciais, fmtVar } from './formato'

describe('formato', () => {
  it('parseValor aceita formatos brasileiros', () => {
    expect(parseValor('1.234,56')).toBe(1234.56)
    expect(parseValor('R$ 2.500')).toBe(2500)
    expect(parseValor('1.234.567')).toBe(1234567)
    expect(parseValor('99,9')).toBe(99.9)
    expect(parseValor('10.5')).toBe(10.5)
    expect(parseValor('abc')).toBeNull()
    expect(parseValor('')).toBeNull()
  })
  it('formata moeda e iniciais', () => {
    expect(fmtBRL(1234).replace(/\s/g, ' ')).toBe('R$ 1.234')
    expect(fmtBRL(null)).toBe('—')
    expect(iniciais('Maria Clara Souza')).toBe('MC')
    expect(fmtVar(0.1)).toMatch(/^\+10,0/)
  })
})
