/**
 * Datas como strings ISO (YYYY-MM-DD) para evitar problemas de fuso.
 * O "hoje" do negócio é calculado em America/Fortaleza (Paraíba, UTC-3).
 */

export const FUSO = 'America/Fortaleza'

export type ISODate = string // 'YYYY-MM-DD'
export type Mes = string // 'YYYY-MM-01'

export function hojeISO(agora: Date = new Date()): ISODate {
  // en-CA formata como YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora)
}

export function mesDe(data: ISODate): Mes {
  return `${data.slice(0, 7)}-01`
}

export function mesAtual(agora: Date = new Date()): Mes {
  return mesDe(hojeISO(agora))
}

function partes(d: ISODate) {
  const [y, m, dd] = d.split('-').map(Number)
  return { y, m, d: dd }
}

/** Data UTC "neutra" para cálculos de calendário (sem fuso). */
export function paraUTC(d: ISODate): Date {
  const p = partes(d)
  return new Date(Date.UTC(p.y, p.m - 1, p.d))
}

export function deUTC(dt: Date): ISODate {
  return dt.toISOString().slice(0, 10)
}

export function somarDias(d: ISODate, n: number): ISODate {
  const dt = paraUTC(d)
  dt.setUTCDate(dt.getUTCDate() + n)
  return deUTC(dt)
}

export function somarMeses(mes: Mes, n: number): Mes {
  const p = partes(mes)
  const dt = new Date(Date.UTC(p.y, p.m - 1 + n, 1))
  return deUTC(dt)
}

export function fimDoMes(mes: Mes): ISODate {
  return somarDias(somarMeses(mes, 1), -1)
}

export function diasDoMes(mes: Mes): ISODate[] {
  const fim = fimDoMes(mes)
  const out: ISODate[] = []
  for (let d = mes; d <= fim; d = somarDias(d, 1)) out.push(d)
  return out
}

/** 0 = domingo … 6 = sábado */
export function diaDaSemana(d: ISODate): number {
  return paraUTC(d).getUTCDay()
}

/** Segunda-feira da semana da data. */
export function inicioDaSemana(d: ISODate): ISODate {
  const dow = diaDaSemana(d)
  return somarDias(d, dow === 0 ? -6 : 1 - dow)
}

export function dentro(d: ISODate, ini: ISODate, fim: ISODate) {
  return d >= ini && d <= fim
}

const fmtMesLongo = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const fmtMesCurto = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit', timeZone: 'UTC' })
const fmtDia = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
const fmtDiaLongo = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' })
const fmtDataCompleta = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const rotuloMes = (m: Mes) => cap(fmtMesLongo.format(paraUTC(m)))
export const rotuloMesCurto = (m: Mes) => cap(fmtMesCurto.format(paraUTC(m)).replace('.', ''))
export const rotuloDia = (d: ISODate) => fmtDia.format(paraUTC(d))
export const rotuloDiaLongo = (d: ISODate) => fmtDiaLongo.format(paraUTC(d)).replace(/\./g, '')
export const rotuloData = (d: ISODate) => fmtDataCompleta.format(paraUTC(d))

const fmtDataHora = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: FUSO })
export const rotuloDataHora = (iso: string) => fmtDataHora.format(new Date(iso))

/** "há 5 min", "há 2 h", "ontem"… */
export function relativo(iso: string | null | undefined, agora: Date = new Date()): string {
  if (!iso) return 'nunca'
  const diff = (agora.getTime() - new Date(iso).getTime()) / 1000
  if (diff < 45) return 'agora'
  if (diff < 3600) return `há ${Math.round(diff / 60)} min`
  if (diff < 86400) return `há ${Math.round(diff / 3600)} h`
  const dias = Math.round(diff / 86400)
  if (dias === 1) return 'ontem'
  if (dias < 30) return `há ${dias} dias`
  return rotuloDataHora(iso)
}
