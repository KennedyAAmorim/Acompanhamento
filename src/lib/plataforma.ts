/**
 * Detecta plataforma, tema e teclado virtual e expõe como atributos no <html>:
 *  data-plataforma = ios | android | desktop
 *  data-tema       = claro | escuro | sistema (+ classe sistema-escuro)
 *  classe teclado-aberto + variável --kb (altura do teclado)
 */
export type Plataforma = 'ios' | 'android' | 'desktop'
export type Tema = 'claro' | 'escuro' | 'sistema'

export function detectarPlataforma(): Plataforma {
  const ua = navigator.userAgent
  const iPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
  if (/iPhone|iPad|iPod/.test(ua) || iPadOS) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'desktop'
}

export const instalado = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true

const CHAVE_TEMA = 'mka-perf-tema'
const CHAVE_VIDRO = 'mka-perf-sem-vidro'

export function temaSalvo(): Tema {
  const t = localStorage.getItem(CHAVE_TEMA)
  return t === 'claro' || t === 'escuro' ? t : 'sistema'
}

const mqEscuro = () => window.matchMedia('(prefers-color-scheme: dark)')

export function aplicarTema(t: Tema) {
  localStorage.setItem(CHAVE_TEMA, t)
  const html = document.documentElement
  html.dataset.tema = t
  const escuro = t === 'escuro' || (t === 'sistema' && mqEscuro().matches)
  html.classList.toggle('sistema-escuro', t === 'sistema' && escuro)
  const cor = getComputedStyle(html).getPropertyValue('--bg').trim() || (escuro ? '#0a0f1a' : '#f3f5f2')
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', cor))
  window.dispatchEvent(new CustomEvent('tema-alterado'))
}

export const temaEscuroAtivo = () => {
  const h = document.documentElement
  return h.dataset.tema === 'escuro' || h.classList.contains('sistema-escuro')
}

export const semVidroSalvo = () => localStorage.getItem(CHAVE_VIDRO) === '1'
export function aplicarSemVidro(v: boolean) {
  localStorage.setItem(CHAVE_VIDRO, v ? '1' : '0')
  document.documentElement.classList.toggle('sem-transparencia', v)
}

export function iniciarPlataforma() {
  const html = document.documentElement
  html.dataset.plataforma = detectarPlataforma()
  if (instalado()) html.classList.add('instalado')
  aplicarTema(temaSalvo())
  aplicarSemVidro(semVidroSalvo())
  mqEscuro().addEventListener('change', () => {
    if (temaSalvo() === 'sistema') aplicarTema('sistema')
  })

  // Teclado virtual: o visualViewport encolhe quando o teclado abre (iOS e Android)
  const vv = window.visualViewport
  if (vv) {
    const atualizar = () => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      const aberto = kb > 120
      html.style.setProperty('--kb', `${aberto ? Math.round(kb) : 0}px`)
      html.classList.toggle('teclado-aberto', aberto)
    }
    vv.addEventListener('resize', atualizar)
    vv.addEventListener('scroll', atualizar)
    atualizar()
  }
  // garante que o campo focado fique visível acima do teclado
  document.addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement
    if (el.matches('input, textarea, select')) setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 280)
  })
}
