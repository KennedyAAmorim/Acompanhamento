# Multiplataforma

Uma base de código (`dist/`) para todos os dispositivos.

## Hoje: PWA (sem loja, pelo link)

| Plataforma | Como instalar | Observações |
|---|---|---|
| **iPhone / iPad** | Safari › Compartilhar › *Adicionar à Tela de Início* | Abre em tela cheia, respeita notch/Dynamic Island. Precisa ser instalado pelo Safari. Sem push notifications a menos que instalado (iOS 16.4+). |
| **Android** | Chrome › menu ⋮ › *Instalar app* | Experiência quase nativa; barra inferior estilo Material. |
| **macOS** | Safari 17+: *Arquivo › Adicionar ao Dock*; ou Chrome/Edge: ícone de instalar na barra de endereço | Janela própria no Dock. |
| **Windows** | Chrome ou Edge: ícone de instalar na barra de endereço | Atalho no Menu Iniciar e na barra de tarefas. |

Limitações gerais do PWA: não aparece nas lojas; atualizações chegam automaticamente (service worker); sem acesso a APIs nativas avançadas — nada disso é necessário para as funções atuais.

## Lojas (quando quiser publicar)

### iOS e Android — Capacitor
O arquivo `capacitor.config.json` já está pronto.

```bash
npm i -D @capacitor/cli && npm i @capacitor/core @capacitor/ios @capacitor/android
npm run build
npx cap add ios && npx cap add android
npx cap sync
npx cap open ios       # requer macOS + Xcode
npx cap open android   # requer Android Studio
```

- **App Store**: conta Apple Developer (US$ 99/ano), ícones/splash, política de privacidade, revisão da Apple. A Apple pode recusar apps que sejam “só um site”; o modo offline, o formulário nativo e o uso em campo ajudam a justificar.
- **Google Play**: conta de desenvolvedor (US$ 25 única vez), app assinado (AAB), ficha da loja, teste fechado com testadores antes da produção (regra para contas novas).
- Para distribuição só interna, alternativas sem loja pública: Apple Business Manager (apps personalizados) e Google Play teste interno/privado.

### macOS e Windows — Tauri (opcional)
O PWA instalado já cobre o uso. Para um instalador `.dmg`/`.msi`:

```bash
npm i -D @tauri-apps/cli
npx tauri init   # frontendDist = ../dist
npx tauri build  # gerar no próprio sistema (macOS para .dmg, Windows para .msi)
```

Requer Rust. Para distribuir sem alertas: certificado de assinatura (Apple Developer ID + notarização; certificado de código no Windows).

## Liquid Glass — o que é real

A interface **reproduz o conceito visual do Liquid Glass da Apple com CSS** (`backdrop-filter: blur() saturate()`, superfícies translúcidas, bordas e brilho sutis) na barra superior, barra inferior flutuante, menus, *sheets* e toasts. **Não usa os componentes nativos do iOS 26** — isso só seria possível com UI nativa (SwiftUI) ou plugin nativo no Capacitor.

Cuidados implementados:
- dados (números, gráficos, tabelas) ficam sempre em superfícies sólidas — o vidro é só na navegação;
- *fallback* sólido quando o navegador não suporta `backdrop-filter`, quando o sistema pede **transparência reduzida** ou **alto contraste**, e opção manual em *Perfil › Reduzir transparência*;
- **Android** usa superfícies tonais (Material 3), sem imitar elementos da Apple;
- respeita modo claro/escuro, tamanho de fonte do sistema e **redução de movimento**.

## Testes de dispositivos

`npm run test:e2e` roda a suíte em: iPhone 15, iPhone SE (tela pequena), Android 412×915, iPad e desktop 1440×900 — verificando rolagem horizontal, navegação inferior dentro da área visível, formulário com botão salvar visível e permissões por perfil. Os testes usam o motor Chromium com emulação do dispositivo; um teste final em aparelho real (Safari no iPhone) continua recomendado antes de liberar para a equipe.
