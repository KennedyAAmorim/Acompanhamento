import type { ISODate, Mes } from './datas'

export type Papel = 'admin' | 'vendedor'

export interface Perfil {
  id: string
  user_id: string | null
  nome: string
  email: string | null
  papel: Papel
  equipe_id: string | null
  ativo: boolean
  ultimo_acesso_em: string | null
  created_at: string
  updated_at: string
}

export interface Equipe {
  id: string
  nome: string
}

export interface Categoria {
  id: string
  nome: string
  cor: string | null
  ordem: number
  ativo: boolean
}

export interface Periodo {
  mes: Mes
  trabalha_sabado: boolean
  feriados: ISODate[]
  fechado: boolean
  observacao: string | null
  updated_at: string
}

export interface Meta {
  id: string
  mes: Mes
  profile_id: string | null
  categoria_id: string | null
  valor: number
  updated_at: string
}

export type TipoRegistro = 'venda' | 'devolucao'

export interface Registro {
  id: string
  vendedor_id: string
  data: ISODate
  tipo: TipoRegistro
  descricao: string
  cliente: string | null
  categoria_id: string | null
  valor: number
  observacoes: string | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface VendaDiaria {
  vendedor_id: string
  data: ISODate
  categoria_id: string | null
  valor_liquido: number
  valor_vendas: number
  valor_devolucoes: number
  qtd_registros: number
  ultima_atualizacao: string
}

export interface Convite {
  id: string
  profile_id: string
  tipo: 'acesso' | 'redefinicao'
  expira_em: string
  usado_em: string | null
  revogado_em: string | null
  created_at: string
}

export interface LogAuditoria {
  id: number
  ocorrido_em: string
  ator_id: string | null
  ator_nome: string | null
  tabela: string
  registro_id: string | null
  operacao: string
  antes: Record<string, unknown> | null
  depois: Record<string, unknown> | null
}
