import { registerSW } from 'virtual:pwa-register'

/** Service worker: cache do app (não dos dados) e atualização automática de versão. */
export function registrarServiceWorker() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return
  const atualizar = registerSW({
    immediate: true,
    onNeedRefresh() {
      // nova versão publicada: aplica quando o usuário não estiver digitando
      const aplicar = () => {
        if (document.querySelector('.sheet')) return setTimeout(aplicar, 15_000)
        atualizar(true)
      }
      aplicar()
    },
    onRegisteredSW(_url, reg) {
      if (reg) setInterval(() => reg.update().catch(() => {}), 60 * 60_000)
    },
  })
}
