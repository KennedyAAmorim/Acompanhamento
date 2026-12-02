/**
 * Formulário de registro (novo/edição) em bottom sheet — pensado para uso com uma mão no celular.
 * - id gerado ao abrir: reenvios não duplicam (idempotência no banco)
 * - validação com zod antes de enviar; o banco valida de novo
 * - sem internet: o registro vai para a fila e é enviado ao reconectar
 */
import { useMemo, useState, useSyncExternalStore } from 'react'
import { z } from 'zod'
import { useQueryClient } from '@tanstack/react-query'
import { Sheet, useConfirmar, useToast } from '../../components/ui'
import { api } from '../../services/api'
import { useAuth } from '../../auth/AuthProvider'
import { useCategorias, usePerfis } from '../../hooks/dados'
import { salvarRegistroComFila } from '../../services/sincronizacao'
import { mensagemErro } from '../../lib/supabase'
import { fmtBRL2, parseValor } from '../../lib/formato'
import { hojeISO, somarDias } from '../../lib/datas'
import type { Registro, TipoRegistro } from '../../lib/tipos'

/* ------------------------------------------------------------------ store do formulário global */
type Estado = { aberto: boolean; registro: Registro | null; vendedorPadrao?: string }
let estado: Estado = { aberto: false, registro: null }
const ouvintes = new Set<() => void>()
const setEstado = (e: Estado) => {
  estado = e
  ouvintes.forEach((f) => f())
}
export function useNovoRegistro() {
  const s = useSyncExternalStore((f) => (ouvintes.add(f), () => ouvintes.delete(f)), () => estado)
  return {
    ...s,
    abrir: (registro: Registro | null = null, vendedorPadrao?: string) => setEstado({ aberto: true, registro, vendedorPadrao }),
    fechar: () => setEstado({ ...estado, aberto: false }),
  }
}

/* ------------------------------------------------------------------ validação */
const esquema = z.object({
  vendedor_id: z.string().uuid({ message: 'Selecione o vendedor.' }),
  data: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.')
    .refine((d) => d <= somarDias(hojeISO(), 1), 'A data não pode estar no futuro.')
    .refine((d) => d >= '2000-01-01', 'Data inválida.'),
  tipo: z.enum(['venda', 'devolucao']),
  descricao: z.string().trim().min(1, 'Descreva o registro.').max(200, 'Máximo de 200 caracteres.'),
  cliente: z.string().trim().max(120, 'Máximo de 120 caracteres.').nullable(),
  categoria_id: z.string().uuid().nullable(),
  valor: z.number({ message: 'Informe o valor.' }).positive('O valor deve ser maior que zero.').lt(100_000_000, 'Valor muito alto.'),
  observacoes: z.string().trim().max(1000, 'Máximo de 1000 caracteres.').nullable(),
})

type Erros = Partial<Record<keyof z.infer<typeof esquema>, string>>

export function NovoRegistroGlobal() {
  const { aberto, registro, vendedorPadrao, fechar } = useNovoRegistro()
  return aberto ? <FormRegistro registro={registro} vendedorPadrao={vendedorPadrao} aoFechar={fechar} /> : null
}

function FormRegistro({ registro, vendedorPadrao, aoFechar }: { registro: Registro | null; vendedorPadrao?: string; aoFechar: () => void }) {
  const { perfil, isAdmin } = useAuth()
  const categorias = useCategorias()
  const perfis = usePerfis()
  const qc = useQueryClient()
  const toast = useToast()
  const edicao = !!registro
  const [id, setId] = useState(() => registro?.id ?? crypto.randomUUID())
  const [tipo, setTipo] = useState<TipoRegistro>(registro?.tipo ?? 'venda')
  const [valorTxt, setValorTxt] = useState(registro ? String(registro.valor).replace('.', ',') : '')
  const [data, setData] = useState(registro?.data ?? hojeISO())
  const [descricao, setDescricao] = useState(registro?.descricao ?? '')
  const [cliente, setCliente] = useState(registro?.cliente ?? '')
  const [categoria, setCategoria] = useState<string | null>(registro?.categoria_id ?? null)
  const [obs, setObs] = useState(registro?.observacoes ?? '')
  const [vendedor, setVendedor] = useState(registro?.vendedor_id ?? vendedorPadrao ?? (isAdmin ? '' : perfil?.id ?? ''))
  const [erros, setErros] = useState<Erros>({})
  const [salvando, setSalvando] = useState(false)
  const { confirmar, elemento: confirmacao } = useConfirmar()

  const podeEditar = !edicao || isAdmin || (registro!.created_by === perfil?.id && registro!.vendedor_id === perfil?.id)
  const vendedores = useMemo(() => (perfis.data ?? []).filter((p) => p.ativo), [perfis.data])
  const valor = parseValor(valorTxt)

  async function salvar(continuar: boolean) {
    const entrada = {
      vendedor_id: vendedor,
      data,
      tipo,
      descricao,
      cliente: cliente.trim() || null,
      categoria_id: categoria,
      valor: valor ?? (undefined as unknown as number),
      observacoes: obs.trim() || null,
    }
    const r = esquema.safeParse(entrada)
    if (!r.success) {
      const e: Erros = {}
      for (const i of r.error.issues) e[i.path[0] as keyof Erros] ??= i.message
      setErros(e)
      return
    }
    setErros({})
    setSalvando(true)
    try {
      const res = await salvarRegistroComFila({ id, ...r.data }, !edicao)
      qc.invalidateQueries({ queryKey: ['registros'] })
      qc.invalidateQueries({ queryKey: ['vendas'] })
      toast(res === 'na-fila' ? 'Sem conexão: registro guardado e será enviado automaticamente.' : edicao ? 'Registro atualizado.' : 'Registro salvo.', res === 'na-fila' ? 'info' : 'ok')
      if (continuar) {
        setId(crypto.randomUUID())
        setValorTxt('')
        setDescricao('')
        setCliente('')
        setObs('')
      } else aoFechar()
    } catch (e) {
      toast(mensagemErro(e), 'erro')
    } finally {
      setSalvando(false)
    }
  }

  async function excluir() {
    if (!registro) return
    const ok = await confirmar({ titulo: 'Excluir registro?', texto: 'O registro sai dos totais. A exclusão fica registrada no histórico.', acao: 'Excluir', perigo: true })
    if (!ok) return
    setSalvando(true)
    try {
      await api.excluirRegistro(registro.id)
      qc.invalidateQueries({ queryKey: ['registros'] })
      qc.invalidateQueries({ queryKey: ['vendas'] })
      toast('Registro excluído.')
      aoFechar()
    } catch (e) {
      toast(mensagemErro(e), 'erro')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
    {confirmacao}
    <Sheet
      aberto
      aoFechar={aoFechar}
      titulo={edicao ? (podeEditar ? 'Editar registro' : 'Detalhes do registro') : 'Novo registro'}
      rodape={
        podeEditar ? (
          <>
            {edicao && (
              <button className="btn perigo" disabled={salvando} onClick={excluir} style={{ flex: '0 0 auto' }}>
                Excluir
              </button>
            )}
            {!edicao && (
              <button className="btn" disabled={salvando} onClick={() => salvar(true)}>
                Salvar e novo
              </button>
            )}
            <button className="btn primario" disabled={salvando} onClick={() => salvar(false)}>
              {salvando ? <span className="spinner" /> : null}
              {edicao ? 'Salvar alterações' : 'Salvar'}
            </button>
          </>
        ) : (
          <button className="btn" onClick={aoFechar}>Fechar</button>
        )
      }
    >
      <form className="form" onSubmit={(e) => { e.preventDefault(); salvar(false) }} noValidate>
        {!podeEditar && (
          <div className="aviso info small">Este registro foi lançado pelo supervisor. Você pode consultá-lo, mas não alterá-lo.</div>
        )}
        <fieldset disabled={!podeEditar || salvando} style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 14 }}>
          <div className="seg" role="group" aria-label="Tipo de registro" style={{ width: '100%' }}>
            {(['venda', 'devolucao'] as const).map((t) => (
              <button key={t} type="button" aria-pressed={tipo === t} style={{ flex: 1 }} onClick={() => setTipo(t)}>
                {t === 'venda' ? 'Venda / faturamento' : 'Devolução'}
              </button>
            ))}
          </div>

          <label className="campo">
            <span>Valor (R$)</span>
            <input
              className="input valor"
              inputMode="decimal"
              enterKeyHint="next"
              placeholder="0,00"
              autoComplete="off"
              value={valorTxt}
              onChange={(e) => setValorTxt(e.target.value.replace(/[^\d.,]/g, ''))}
              aria-invalid={!!erros.valor}
              autoFocus={!edicao}
            />
            {valor != null && valor > 0 && <span className="ajuda">{fmtBRL2(valor)}{tipo === 'devolucao' ? ' · será descontado do faturamento' : ''}</span>}
            {erros.valor && <span className="erro">{erros.valor}</span>}
          </label>

          {isAdmin && (
            <label className="campo">
              <span>Vendedor</span>
              <select className="select" value={vendedor} onChange={(e) => setVendedor(e.target.value)} aria-invalid={!!erros.vendedor_id}>
                <option value="">Selecione…</option>
                {vendedores.map((p) => (
                  <option key={p.id} value={p.id}>{p.nome}</option>
                ))}
              </select>
              {erros.vendedor_id && <span className="erro">{erros.vendedor_id}</span>}
            </label>
          )}

          <div className="linha-campos">
            <label className="campo">
              <span>Data</span>
              <input className="input" type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} aria-invalid={!!erros.data} />
              {erros.data && <span className="erro">{erros.data}</span>}
            </label>
            <label className="campo">
              <span>Cliente / rede <span className="faint">(opcional)</span></span>
              <input className="input" value={cliente} maxLength={120} enterKeyHint="next" autoComplete="off" onChange={(e) => setCliente(e.target.value)} />
            </label>
          </div>

          <label className="campo">
            <span>Descrição</span>
            <input className="input" value={descricao} maxLength={200} placeholder="Ex.: Pedido nº 1234" enterKeyHint="done" onChange={(e) => setDescricao(e.target.value)} aria-invalid={!!erros.descricao} />
            {erros.descricao && <span className="erro">{erros.descricao}</span>}
          </label>

          <div className="campo">
            <span>Categoria</span>
            <div className="filtros" role="radiogroup" aria-label="Categoria" style={{ flexWrap: 'wrap', overflow: 'visible' }}>
              <button type="button" role="radio" aria-checked={categoria === null} className={`chip${categoria === null ? ' on' : ''}`} onClick={() => setCategoria(null)}>Sem categoria</button>
              {(categorias.data ?? []).filter((c) => c.ativo || c.id === categoria).map((c) => (
                <button key={c.id} type="button" role="radio" aria-checked={categoria === c.id} className={`chip${categoria === c.id ? ' on' : ''}`} onClick={() => setCategoria(c.id)}>
                  {c.nome}
                </button>
              ))}
            </div>
          </div>

          <label className="campo">
            <span>Observações <span className="faint">(opcional)</span></span>
            <textarea className="textarea" value={obs} maxLength={1000} rows={2} onChange={(e) => setObs(e.target.value)} />
            {erros.observacoes && <span className="erro">{erros.observacoes}</span>}
          </label>
        </fieldset>
        <button type="submit" hidden />
      </form>
    </Sheet>
    </>
  )
}
