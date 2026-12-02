import { expect, test, type Page } from '@playwright/test'
import { entrar, mockSupabase, U } from './mock-supabase'

/** Nenhum elemento pode estourar a largura da tela (sem rolagem horizontal da página). */
async function semEstouroHorizontal(page: Page) {
  // compara com a largura REAL do aparelho (em emulação móvel o navegador "afasta o zoom" se algo estoura)
  const largura = page.viewportSize()!.width
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }))
  expect(r.w, 'viewport de layout maior que a tela (zoom out)').toBeLessThanOrEqual(largura + 1)
  expect(r.sw, 'rolagem horizontal na página').toBeLessThanOrEqual(largura + 1)
}

test.describe('acesso', () => {
  test('login exige credenciais válidas', async ({ page }) => {
    await mockSupabase(page, 'ana')
    await page.goto('./#/login')
    await page.getByLabel('E-mail').fill(U.ana.email)
    await page.getByLabel('Senha').fill('errada')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos')
    await semEstouroHorizontal(page)
  })

  test('rota protegida sem sessão vai para o login', async ({ page }) => {
    await mockSupabase(page, 'ana')
    await page.goto('./#/usuarios')
    await expect(page).toHaveURL(/#\/login/)
  })

  test('convite: valida senha e cria acesso', async ({ page }) => {
    const cap = await mockSupabase(page, 'ana')
    await page.goto(`./#/convite/${'a'.repeat(64)}`)
    await expect(page.getByRole('heading', { name: /Olá, Vendedor/ })).toBeVisible()
    await page.getByLabel('Nova senha').fill('curta')
    await page.getByLabel('Confirmar senha').fill('curta')
    await page.getByRole('button', { name: /Criar senha/ }).click()
    await expect(page.getByRole('alert')).toContainText('8 caracteres')
    await page.getByLabel('Nova senha').fill('senha-teste-1')
    await page.getByLabel('Confirmar senha').fill('senha-teste-1')
    await page.getByRole('button', { name: /Criar senha/ }).click()
    await expect(page).not.toHaveURL(/convite/)
    expect(cap.some((c) => c.metodo === 'POST' && c.caminho.startsWith('/functions/v1/convite'))).toBe(true)
  })

  test('esqueci minha senha não revela se o e-mail existe', async ({ page }) => {
    await mockSupabase(page, 'ana')
    await page.goto('./#/login')
    await page.getByRole('button', { name: 'Esqueci minha senha' }).click()
    await page.getByLabel('E-mail').fill('qualquer@teste.invalid')
    await page.getByRole('button', { name: 'Enviar link' }).click()
    await expect(page.getByText(/Se o e-mail estiver cadastrado/)).toBeVisible()
  })
})

test.describe('supervisor', () => {
  test.beforeEach(async ({ page }) => {
    await mockSupabase(page, 'admin')
    await entrar(page, 'admin')
    await expect(page.getByRole('heading', { name: /Onde estamos/ })).toBeVisible()
  })

  test('painel da equipe com KPIs, gráficos e vendedores', async ({ page }, info) => {
    await expect(page.getByText('Faturamento realizado')).toBeVisible()
    await expect(page.getByText('Vendedores ativos')).toBeVisible()
    await expect(page.locator('canvas').first()).toBeVisible()
    await expect(page.getByText('Vendedora Teste Ana').filter({ visible: true }).first()).toBeVisible()
    await semEstouroHorizontal(page)
    await page.screenshot({ path: `test-results/telas/admin-painel-${info.project.name}.png`, fullPage: true })
  })

  test('detalhe individual e ranking', async ({ page }, info) => {
    await page.getByText('Vendedor Teste Bruno').filter({ visible: true }).first().click()
    await expect(page.getByRole('heading', { name: 'Vendedor Teste Bruno' })).toBeVisible()
    await expect(page.getByText('Histórico mensal')).toBeVisible()
    await semEstouroHorizontal(page)
    await page.screenshot({ path: `test-results/telas/admin-individual-${info.project.name}.png`, fullPage: true })
    await page.goto('./#/ranking')
    await expect(page.getByRole('heading', { name: 'Ranking de vendedores' })).toBeVisible()
    await semEstouroHorizontal(page)
  })

  test('cadastro de usuário gera link de convite', async ({ page }, info) => {
    await page.goto('./#/usuarios')
    await page.getByRole('button', { name: 'Novo usuário' }).click()
    await page.getByLabel('Nome completo').fill('Novo Vendedor Teste')
    await page.getByLabel('E-mail de acesso').fill('novo@teste.invalid')
    await page.getByRole('button', { name: /Cadastrar e gerar convite/ }).click()
    await expect(page.getByRole('heading', { name: 'Link de convite gerado' })).toBeVisible()
    await expect(page.locator('textarea')).toHaveValue(/#\/convite\/a{64}$/)
    await page.screenshot({ path: `test-results/telas/admin-convite-${info.project.name}.png` })
  })

  test('metas: telas de edição e período', async ({ page }) => {
    await page.goto('./#/metas')
    await expect(page.getByRole('heading', { name: /Metas e período/ })).toBeVisible()
    await expect(page.getByLabel('Meta de Vendedora Teste Ana')).toHaveValue(/1000000/)
    await semEstouroHorizontal(page)
  })

  test('relatórios e auditoria abrem', async ({ page }) => {
    await page.goto('./#/relatorios')
    await expect(page.getByRole('heading', { name: 'Resultado por vendedor' })).toBeVisible()
    await page.goto('./#/auditoria')
    await expect(page.getByRole('heading', { name: 'Histórico de alterações' })).toBeVisible()
    await semEstouroHorizontal(page)
  })
})

test.describe('vendedor', () => {
  test('vê só o próprio painel e não acessa telas de admin', async ({ page }, info) => {
    await mockSupabase(page, 'ana')
    await entrar(page, 'ana')
    await expect(page.getByRole('heading', { name: 'Olá, Vendedora' })).toBeVisible()
    await expect(page.getByText('Vendedor Teste Bruno').filter({ visible: true })).toHaveCount(0)
    await semEstouroHorizontal(page)
    await page.screenshot({ path: `test-results/telas/vendedor-painel-${info.project.name}.png`, fullPage: true })
    for (const rota of ['usuarios', 'auditoria', 'ranking', 'performance', 'configuracoes']) {
      await page.goto(`./#/${rota}`)
      await expect(page).toHaveURL(/#\/$/)
    }
  })

  test('novo registro: valida e envia com id único', async ({ page }, info) => {
    const cap = await mockSupabase(page, 'ana')
    await entrar(page, 'ana')
    await expect(page.getByRole('heading', { name: 'Olá, Vendedora' })).toBeVisible()
    const mobile = (page.viewportSize()?.width ?? 1000) < 1024
    if (mobile) await page.getByRole('button', { name: 'Novo registro' }).first().click()
    else await page.locator('.fab').click()
    const dialogo = page.getByRole('dialog')
    await expect(dialogo).toBeVisible()
    await dialogo.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(dialogo.getByText('Informe o valor.')).toBeVisible()
    await dialogo.getByLabel('Valor (R$)').fill('1.234,56')
    await dialogo.getByLabel('Descrição').fill('Pedido teste e2e')
    await dialogo.getByRole('radio', { name: 'Categoria A' }).click()
    await page.screenshot({ path: `test-results/telas/vendedor-form-${info.project.name}.png` })
    // o botão salvar precisa estar dentro da tela (não escondido)
    const caixa = await dialogo.getByRole('button', { name: 'Salvar', exact: true }).boundingBox()
    expect(caixa!.y + caixa!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
    await dialogo.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(dialogo).toBeHidden()
    const post = cap.find((c) => c.metodo === 'POST' && c.caminho.startsWith('/rest/v1/registros'))
    expect(post).toBeTruthy()
    const corpo = (Array.isArray(post!.corpo) ? post!.corpo[0] : post!.corpo) as Record<string, unknown>
    expect(corpo).toMatchObject({ vendedor_id: U.ana.pid, valor: 1234.56, descricao: 'Pedido teste e2e', tipo: 'venda' })
    expect(String(corpo.id)).toMatch(/^[0-9a-f-]{36}$/)
  })

  test('navegação inferior no celular e respeito à área segura', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) >= 1024, 'só mobile/tablet')
    await mockSupabase(page, 'ana')
    await entrar(page, 'ana')
    const barra = page.getByRole('navigation', { name: 'Navegação rápida' })
    await expect(barra).toBeVisible()
    await expect(barra.getByRole('link')).toHaveCount(4)
    const b = await barra.boundingBox()
    expect(b!.y + b!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
    await barra.getByRole('link', { name: 'Registros' }).click()
    await expect(page.getByRole('heading', { name: 'Meus registros' })).toBeVisible()
    await semEstouroHorizontal(page)
  })
})
