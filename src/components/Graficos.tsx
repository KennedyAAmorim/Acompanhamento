/**
 * Gráficos (Chart.js, carregado sob demanda).
 * Regras: um único eixo Y por gráfico, cores categóricas em ordem fixa
 * (validadas para daltonismo), texto sempre nas cores de texto, tooltip em todos.
 */
import { useEffect, useMemo, useState } from 'react'
import {
  Chart as ChartJS,
  BarController,
  BarElement,
  CategoryScale,
  Filler,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  type ChartData,
  type ChartOptions,
  type Plugin,
} from 'chart.js'
import { Bar, Line } from 'react-chartjs-2'
import { fmtBRL, fmtCompacto, fmtPct } from '../lib/formato'
import { rotuloDia, rotuloMesCurto, type ISODate, type Mes } from '../lib/datas'
import type { serieAcumulada } from '../lib/metricas'

ChartJS.register(BarController, BarElement, CategoryScale, LinearScale, LineController, LineElement, PointElement, Tooltip, Filler)

function lerCores() {
  const s = getComputedStyle(document.documentElement)
  const v = (n: string) => s.getPropertyValue(n).trim()
  return {
    c1: v('--chart-1'),
    c2: v('--chart-2'),
    c3: v('--chart-3'),
    meta: v('--chart-meta'),
    grid: v('--chart-grid'),
    texto: v('--text-dim'),
    textoForte: v('--text'),
    superficie: v('--surface'),
    borda: v('--border'),
    fonte: v('--font-ui') || 'Inter, system-ui, sans-serif',
  }
}
type Cores = ReturnType<typeof lerCores>

/** Relê as cores quando o tema muda. */
function useCores(): Cores {
  const [cores, setCores] = useState(lerCores)
  useEffect(() => {
    const f = () => requestAnimationFrame(() => setCores(lerCores()))
    window.addEventListener('tema-alterado', f)
    return () => window.removeEventListener('tema-alterado', f)
  }, [])
  return cores
}

const reduzMovimento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function base(c: Cores, opts: { pct?: boolean; horizontal?: boolean } = {}): ChartOptions<'bar' | 'line'> {
  const fmtEixo = (v: number | string) => (opts.pct ? fmtPct(Number(v)) : fmtCompacto(Number(v)))
  const eixoValor = {
    beginAtZero: true,
    grid: { color: c.grid, drawTicks: false },
    border: { display: false },
    ticks: { color: c.texto, font: { size: 11, family: c.fonte }, padding: 8, maxTicksLimit: 6, callback: fmtEixo },
  }
  const eixoCat = {
    grid: { display: false },
    border: { color: c.borda },
    ticks: { color: c.texto, font: { size: 11, family: c.fonte }, maxRotation: 0, autoSkipPadding: 10 },
  }
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: reduzMovimento() ? false : { duration: 500 },
    indexAxis: opts.horizontal ? 'y' : 'x',
    interaction: { mode: 'index', intersect: false },
    layout: { padding: { top: 4, right: 6 } },
    scales: opts.horizontal ? { x: eixoValor, y: eixoCat } : { x: eixoCat, y: eixoValor },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: c.superficie,
        titleColor: c.textoForte,
        bodyColor: c.textoForte,
        borderColor: c.borda,
        borderWidth: 1,
        padding: 10,
        cornerRadius: 12,
        boxPadding: 4,
        usePointStyle: true,
        titleFont: { family: c.fonte, weight: 600 },
        bodyFont: { family: c.fonte },
        callbacks: {
          label: (ctx) => {
            const v = ctx.parsed[opts.horizontal ? 'x' : 'y']
            if (v == null) return ''
            return ` ${ctx.dataset.label}: ${opts.pct ? fmtPct(v) : fmtBRL(v)}`
          },
        },
      },
    },
  } as ChartOptions<'bar' | 'line'>
}

/** Linha de referência (ex.: 100% da meta) desenhada no eixo de valores. */
function linhaReferencia(valor: number, cor: string, horizontal: boolean): Plugin<'bar'> {
  return {
    id: 'referencia',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart
      const escala = chart.scales[horizontal ? 'x' : 'y']
      if (!escala) return
      const p = escala.getPixelForValue(valor)
      ctx.save()
      ctx.strokeStyle = cor
      ctx.globalAlpha = 0.55
      ctx.setLineDash([4, 4])
      ctx.lineWidth = 1.5
      ctx.beginPath()
      if (horizontal) {
        ctx.moveTo(p, chartArea.top)
        ctx.lineTo(p, chartArea.bottom)
      } else {
        ctx.moveTo(chartArea.left, p)
        ctx.lineTo(chartArea.right, p)
      }
      ctx.stroke()
      ctx.restore()
    },
  }
}

export function Legenda({ itens }: { itens: { cor: string; texto: string; tipo?: 'barra' | 'linha' | 'tracejada' }[] }) {
  return (
    <div className="legenda">
      {itens.map((i) => (
        <span key={i.texto}>
          <i className={i.tipo === 'linha' ? 'linha' : i.tipo === 'tracejada' ? 'tracejada' : ''} style={{ background: i.cor, color: i.cor }} />
          {i.texto}
        </span>
      ))}
    </div>
  )
}

const barra = { borderRadius: 4, borderSkipped: 'start' as const, maxBarThickness: 28, categoryPercentage: 0.72, barPercentage: 0.9 }

// ------------------------------------------------------------------ faturamento diário
export function GraficoDiario({ pontos, metaDiaria }: { pontos: ReturnType<typeof serieAcumulada>; metaDiaria: number | null }) {
  const c = useCores()
  const uteis = pontos.filter((p) => p.diaUtil || (p.realizadoDia ?? 0) !== 0)
  const data: ChartData<'bar' | 'line'> = {
    labels: uteis.map((p) => rotuloDia(p.data)),
    datasets: [
      { type: 'bar', label: 'Faturado no dia', data: uteis.map((p) => p.realizadoDia), backgroundColor: c.c1, ...barra },
      ...(metaDiaria
        ? [{ type: 'line' as const, label: 'Meta diária', data: uteis.map((p) => (p.diaUtil ? metaDiaria : null)), borderColor: c.meta, borderWidth: 1.5, borderDash: [5, 4], pointRadius: 0, pointHitRadius: 8, spanGaps: true }]
        : []),
    ],
  }
  return (
    <>
      <div className="grafico">
        <Bar data={data as ChartData<'bar'>} options={base(c) as ChartOptions<'bar'>} aria-label="Gráfico de faturamento diário" role="img" />
      </div>
      <Legenda itens={[{ cor: c.c1, texto: 'Faturado no dia' }, ...(metaDiaria ? [{ cor: c.meta, texto: 'Meta diária', tipo: 'tracejada' as const }] : [])]} />
    </>
  )
}

// ------------------------------------------------------------------ evolução acumulada + projeção
export function GraficoAcumulado({ pontos }: { pontos: ReturnType<typeof serieAcumulada> }) {
  const c = useCores()
  const temProj = pontos.some((p) => p.projecaoAcum != null)
  const ultimoReal = pontos.reduce((u, p, i) => (p.realizadoAcum != null ? i : u), -1)
  const data: ChartData<'line'> = {
    labels: pontos.map((p) => rotuloDia(p.data)),
    datasets: [
      {
        label: 'Realizado acumulado',
        data: pontos.map((p) => p.realizadoAcum),
        borderColor: c.c1,
        backgroundColor: c.c1 + '1f',
        fill: 'origin',
        borderWidth: 2,
        // marca o último ponto realizado (com 1 dia só a linha não aparece)
        pointRadius: pontos.map((_, i) => (i === ultimoReal ? 4 : 0)),
        pointBackgroundColor: c.c1,
        pointHoverRadius: 5,
        pointHitRadius: 10,
        tension: 0.25,
      },
      {
        label: 'Meta acumulada (ritmo ideal)',
        data: pontos.map((p) => p.metaAcum),
        borderColor: c.meta,
        borderWidth: 1.5,
        borderDash: [5, 4],
        pointRadius: 0,
        pointHitRadius: 10,
      },
      ...(temProj
        ? [{ label: 'Projeção de fechamento', data: pontos.map((p) => p.projecaoAcum), borderColor: c.c2, borderWidth: 2, borderDash: [2, 4], pointRadius: 0, pointHitRadius: 10, tension: 0.2 }]
        : []),
    ],
  }
  return (
    <>
      <div className="grafico alto">
        <Line data={data} options={base(c) as ChartOptions<'line'>} aria-label="Gráfico de evolução acumulada com meta e projeção" role="img" />
      </div>
      <Legenda
        itens={[
          { cor: c.c1, texto: 'Realizado acumulado', tipo: 'linha' },
          { cor: c.meta, texto: 'Meta acumulada (ritmo ideal)', tipo: 'tracejada' },
          ...(temProj ? [{ cor: c.c2, texto: 'Projeção de fechamento', tipo: 'tracejada' as const }] : []),
        ]}
      />
    </>
  )
}

// ------------------------------------------------------------------ comparativo entre vendedores (R$)
export function GraficoComparativo({ linhas }: { linhas: { nome: string; meta: number; realizado: number }[] }) {
  const c = useCores()
  const data: ChartData<'bar'> = {
    labels: linhas.map((l) => primeiroNome(l.nome)),
    datasets: [
      { label: 'Realizado', data: linhas.map((l) => l.realizado), backgroundColor: c.c1, ...barra },
      { label: 'Meta', data: linhas.map((l) => l.meta), backgroundColor: c.meta + '30', borderColor: c.meta + '80', borderWidth: 1, ...barra },
    ],
  }
  const altura = Math.max(200, linhas.length * 56 + 40)
  return (
    <>
      <div className="grafico" style={{ height: altura }}>
        <Bar data={data} options={base(c, { horizontal: true }) as ChartOptions<'bar'>} aria-label="Comparativo de realizado e meta por vendedor" role="img" />
      </div>
      <Legenda itens={[{ cor: c.c1, texto: 'Realizado' }, { cor: c.meta + '40', texto: 'Meta' }]} />
    </>
  )
}

// ------------------------------------------------------------------ atingimento (%)
export function GraficoAtingimento({ linhas }: { linhas: { nome: string; atingimento: number | null; projecaoPct: number | null }[] }) {
  const c = useCores()
  const plugins = useMemo(() => [linhaReferencia(1, c.meta, true)], [c.meta])
  const data: ChartData<'bar'> = {
    labels: linhas.map((l) => primeiroNome(l.nome)),
    datasets: [
      { label: 'Atingimento atual', data: linhas.map((l) => l.atingimento ?? 0), backgroundColor: c.c1, ...barra },
      { label: 'Projeção de fechamento', data: linhas.map((l) => l.projecaoPct ?? 0), backgroundColor: c.c2, ...barra },
    ],
  }
  const altura = Math.max(200, linhas.length * 56 + 40)
  return (
    <>
      <div className="grafico" style={{ height: altura }}>
        <Bar data={data} options={base(c, { pct: true, horizontal: true }) as ChartOptions<'bar'>} plugins={plugins} aria-label="Atingimento e projeção por vendedor" role="img" />
      </div>
      <Legenda itens={[{ cor: c.c1, texto: 'Atingimento atual' }, { cor: c.c2, texto: 'Projeção de fechamento' }, { cor: c.meta, texto: '100% da meta', tipo: 'tracejada' }]} />
    </>
  )
}

// ------------------------------------------------------------------ evolução mensal
export function GraficoMensal({ meses }: { meses: { mes: Mes; meta: number; realizado: number }[] }) {
  const c = useCores()
  const data: ChartData<'bar'> = {
    labels: meses.map((m) => rotuloMesCurto(m.mes)),
    datasets: [
      { label: 'Realizado', data: meses.map((m) => m.realizado), backgroundColor: c.c1, ...barra },
      { label: 'Meta', data: meses.map((m) => m.meta), backgroundColor: c.meta + '30', borderColor: c.meta + '80', borderWidth: 1, ...barra },
    ],
  }
  return (
    <>
      <div className="grafico">
        <Bar data={data} options={base(c) as ChartOptions<'bar'>} aria-label="Evolução mensal de realizado e meta" role="img" />
      </div>
      <Legenda itens={[{ cor: c.c1, texto: 'Realizado' }, { cor: c.meta + '40', texto: 'Meta' }]} />
    </>
  )
}

// ------------------------------------------------------------------ por categoria (uma série)
export function GraficoCategorias({ itens }: { itens: { nome: string; realizado: number }[] }) {
  const c = useCores()
  const data: ChartData<'bar'> = {
    labels: itens.map((i) => i.nome),
    datasets: [{ label: 'Realizado', data: itens.map((i) => i.realizado), backgroundColor: c.c1, ...barra }],
  }
  return (
    <div className="grafico" style={{ height: Math.max(180, itens.length * 42 + 30) }}>
      <Bar data={data} options={base(c, { horizontal: true }) as ChartOptions<'bar'>} aria-label="Realizado por categoria" role="img" />
    </div>
  )
}

const primeiroNome = (n: string) => {
  const p = n.split(/\s+/)
  return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : n
}

export type { ISODate }
