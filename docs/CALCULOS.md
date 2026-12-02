# Cálculos comerciais

Implementados em `src/lib/metricas.ts` (funções puras, testadas em `metricas.test.ts`). Fuso do negócio: **America/Fortaleza**.

| Indicador | Fórmula |
|---|---|
| Faturamento realizado | Σ vendas − Σ devoluções (registros não excluídos) |
| Dias úteis | seg–sex (+ sábado se configurado no período) − feriados marcados |
| Dias decorridos | dias úteis **antes de hoje** (hoje ainda está em andamento) |
| Dias restantes | dias úteis de hoje até o fim do mês |
| Ideal corrido | decorridos ÷ total |
| Atingimento | realizado ÷ meta |
| Gap | máx(0, meta − realizado) |
| Necessário por dia | gap ÷ dias restantes |
| Média diária | realizado ÷ dias decorridos |
| Projeção de fechamento | realizado ÷ dias decorridos × dias úteis do mês (mês encerrado: = realizado; 1º dia útil: sem base) |
| Meta acumulada ideal | meta × decorridos ÷ total |
| Desvio do ritmo | realizado − meta acumulada ideal |
| Meta diária | meta ÷ dias úteis |
| Meta semanal | meta × dias úteis da semana ÷ dias úteis do mês |
| Vs. mês anterior | realizado (dias completos) ÷ realizado do mês anterior até o **mesmo nº de dias úteis** − 1 |
| Meta da equipe | meta explícita da equipe, se cadastrada; senão soma das metas individuais |

## Situação

- **Meta batida**: realizado ≥ meta
- **No ritmo**: projeção ≥ 100%
- **Atenção**: projeção entre 90% e 100%
- **Abaixo do ritmo**: projeção < 90%

## Ranking

Critérios: maior faturamento, maior % de atingimento, maior evolução (vs. mês anterior no mesmo ponto), melhor desempenho (projeção % da meta) e maior gap (quem precisa de apoio).
