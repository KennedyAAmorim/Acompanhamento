const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const brl2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 })
const num = new Intl.NumberFormat('pt-BR')

export const fmtBRL = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : brl.format(v))
export const fmtBRL2 = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : brl2.format(v))
export const fmtCompacto = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : `R$ ${compacto.format(v)}`)
export const fmtPct = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : pct.format(v))
export const fmtNum = (v: number | null | undefined) => (v == null ? '—' : num.format(v))
export const fmtVar = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : `${v > 0 ? '+' : ''}${pct.format(v)}`)

/** "1.234,56" | "1234.56" | "R$ 1.234" -> 1234.56 */
export function parseValor(txt: string): number | null {
  const s = txt.replace(/[R$\s]/g, '').trim()
  if (!s) return null
  let norm = s
  if (s.includes(',')) norm = s.replace(/\./g, '').replace(',', '.')
  else if ((s.match(/\./g) ?? []).length > 1) norm = s.replace(/\./g, '')
  else if (/^\d{1,3}\.\d{3}$/.test(s)) norm = s.replace('.', '')
  const n = Number(norm)
  return isFinite(n) ? Math.round(n * 100) / 100 : null
}

export const iniciais = (nome: string) =>
  nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
