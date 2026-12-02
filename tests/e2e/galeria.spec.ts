/** Capturas de tela com o mês avançado (rode com E2E_HOJE=AAAA-MM-DD). Não faz parte da suíte padrão. */
import { test, expect } from '@playwright/test'
import { entrar, mockSupabase } from './mock-supabase'

test.skip(!process.env.E2E_HOJE, 'defina E2E_HOJE para gerar a galeria')

for (const tema of ['claro', 'escuro'] as const) {
  test(`galeria ${tema}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce' }) // relógio congelado trava animações
    await page.clock.setFixedTime(new Date(`${process.env.E2E_HOJE}T15:00:00-03:00`))
    await page.addInitScript((t) => localStorage.setItem('mka-perf-tema', t), tema)
    await mockSupabase(page, 'admin')
    await entrar(page, 'admin')
    await expect(page.getByText('Faturamento realizado')).toBeVisible()
    await page.waitForTimeout(900)
    await page.screenshot({ path: `test-results/galeria/${info.project.name}-${tema}-painel.png`, fullPage: true })
    await page.goto('./#/ranking')
    await page.waitForTimeout(500)
    await page.screenshot({ path: `test-results/galeria/${info.project.name}-${tema}-ranking.png`, fullPage: false })
  })
}
