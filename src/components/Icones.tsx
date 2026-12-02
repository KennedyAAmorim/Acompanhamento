/** Ícones em SVG inline (traço 1.8, estilo SF Symbols/Lucide). */
import type { SVGProps } from 'react'

type P = SVGProps<SVGSVGElement>
const base = (d: React.ReactNode) =>
  function Icone(p: P) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
        {d}
      </svg>
    )
  }

export const IcPainel = base(<><rect x="3" y="3" width="7" height="9" rx="2" /><rect x="14" y="3" width="7" height="5" rx="2" /><rect x="14" y="12" width="7" height="9" rx="2" /><rect x="3" y="16" width="7" height="5" rx="2" /></>)
export const IcEquipe = base(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><circle cx="17.5" cy="9" r="2.5" /><path d="M16.5 14.2c2.6.1 4.4 1.8 5 4.8" /></>)
export const IcRanking = base(<><path d="M8 21V11H4v10M14 21V5h-4v16M20 21v-7h-4v7" /><path d="M3 21h18" /></>)
export const IcRegistros = base(<><rect x="4" y="3" width="16" height="18" rx="3" /><path d="M8 8h8M8 12h8M8 16h5" /></>)
export const IcMeta = base(<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></>)
export const IcPerfil = base(<><circle cx="12" cy="8" r="4" /><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6" /></>)
export const IcRelatorio = base(<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>)
export const IcAuditoria = base(<><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></>)
export const IcConfig = base(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>)
export const IcMais = base(<path d="M12 5v14M5 12h14" />)
export const IcMenu = base(<><circle cx="5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="19" cy="12" r="1.3" /></>)
export const IcFechar = base(<path d="M6 6l12 12M18 6L6 18" />)
export const IcSair = base(<><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5M5 12h11" /></>)
export const IcSeta = base(<path d="M9 6l6 6-6 6" />)
export const IcVoltar = base(<path d="M15 6l-6 6 6 6" />)
export const IcBaixo = base(<path d="M6 9l6 6 6-6" />)
export const IcCheck = base(<path d="M5 12.5l4.5 4.5L19 7.5" />)
export const IcAlerta = base(<><path d="M12 3.5l9.5 16.5h-19z" /><path d="M12 10v4M12 17.2v.3" /></>)
export const IcInfo = base(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.8v.3" /></>)
export const IcLink = base(<><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" /><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></>)
export const IcCopiar = base(<><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>)
export const IcWhats = base(<><path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z" /><path d="M9 9.5c.3 2 2.5 4.2 4.5 4.5l1-1 1.8.8c-.2 1-1 1.7-2 1.7A6 6 0 0 1 8 9.2c0-1 .7-1.8 1.7-2l.8 1.8z" /></>)
export const IcEditar = base(<><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></>)
export const IcLixo = base(<><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></>)
export const IcBusca = base(<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></>)
export const IcFiltro = base(<path d="M4 5h16l-6 7.5V19l-4 2v-8.5z" />)
export const IcCalendario = base(<><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>)
export const IcDownload = base(<><path d="M12 4v11M7 10.5l5 5 5-5" /><path d="M4 19.5h16" /></>)
export const IcSol = base(<><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>)
export const IcLua = base(<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />)
export const IcCadeado = base(<><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>)
export const IcTendencia = base(<><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></>)
export const IcRelogio = base(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>)
export const IcNuvem = base(<path d="M7 18.5h10.5a4 4 0 0 0 .6-8 6 6 0 0 0-11.6 1.2A3.5 3.5 0 0 0 7 18.5z" />)
export const IcUsuarioMais = base(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.3-5.5 6.5-5.5 1.6 0 3 .5 4.2 1.3M18 13v6M15 16h6" /></>)
export const IcAtualizar = base(<><path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" /><path d="M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16" /><path d="M20 20v-4h-4" /></>)
