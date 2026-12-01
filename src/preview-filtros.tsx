/**
 * Entrada isolada para conferir a TABELA da Lista jornada 28D sem login:
 * densidade compacta, funil de filtro no cabeçalho e as colunas Índice/Peso
 * fora. Renderiza o `PerformanceTable` DE VERDADE — o que se vê aqui é o que
 * o painel mostra; só os dados são de mentira (os do print, digitados à mão).
 *
 * Rode `npm run dev` e abra http://localhost:5210/preview-filtros.html
 *
 * Não entra no build de produção: `vite.config.ts` não declara
 * `rollupOptions.input`, então só `index.html` é empacotado.
 */
import { StrictMode, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PerformanceTable, { type SortConfig } from './components/PerformanceTable';
import FilterBar from './components/FilterBar';
import { AuthProvider } from './context/AuthContext';
import { CityFocusProvider } from './context/CityFocusContext';
import { camposFiltraveisJornada } from './config/camposFiltraveis';
import { grupoVazio, type FiltroComposto } from './config/filtrosJornada';
import { aplicarFiltroComposto, type ContextoAvaliacao } from './utils/avaliarFiltro';
import type { EnrichedPerformanceRow } from './utils/calculations';
import './index.css';

type Semente = [cidade: string, nome: string, dias: number, ped: number, meta: number, prio: number, rel: number, aval: number | null];

const SEMENTES: Semente[] = [
    ['Bicas', 'Pizzaria e Esfiha da Leo', 4, 0, 4, 5, 0, 0],
    ['Bicas', 'Tamara Silva Bolos, doces e salgados', 1, 0, 1, 1, 0, 0],
    ['Bom Jesus do Itabapoana - RJ / Bom Jesus do Norte - ES', 'Fome Zero', 1, 0, 1, 1, 0, 0],
    ['Muriaé', 'Água na Boca Restaurante', 1, 0, 1, 1, 0, 0],
    ['Muriaé', 'Filadélfia Sushi Bar', 5, 0, 5, 5, 0, 0],
    ['Santos Dumont', 'Clarinha Picolés', 5, 0, 5, 5, 0, 0],
    ['Muriaé', 'Açaí Brasil food', 4, 2, 4, 3, 3, 0],
    ['Muriaé', 'T&K Açai', 7, 4, 8, 3, 0, 1],
    ['Cordeiro / Cantagalo', 'Sabor Todo Dia', 4, 4, 4, 1, 0, 0],
    ['Muriaé', 'Rei da Brasa', 7, 11, 8, 1, 3, 1],
    ['Barroso', 'Império JG Hot Dog', 6, 9, 6, 1, 0, 1],
    ['Muriaé', 'Pastelaria do Gordo', 3, 1, 3, 3, 0, 0],
    ['Barroso', 'Sabor da Roça Marmitex', 6, 5, 6, 3, 0, 1],
    ['Santos Dumont', 'Burger do Zé', 2, 3, 2, 1, 3, 1],
    ['Bicas', 'Açaí da Praça', 5, 0, 5, 5, 0, 0],
    ['Cordeiro / Cantagalo', 'Cantina da Nonna', 7, 6, 8, 3, 0, 1],
    ['Muriaé', 'Doceria Bem Casado', 2, 0, 2, 5, 0, 0],
    ['Barroso', 'Espetinho do Tião', 6, 7, 6, 1, 0, 1],
    ['Bicas', 'Restaurante Sabor Mineiro', 3, 2, 3, 3, 0, 1],
    ['Santos Dumont', 'Pizza Point', 7, 8, 8, 1, 0, 1],
];

/** Campanhas vigentes de mentira — a trilha da coluna Promoções sai daqui. */
const CAMPANHAS = ['Super Promos', 'Combo da Semana', 'Frete Grátis'];
const ESTADOS = ['aprovado', 'pendente', 'rascunho', 'caiu', 'sem item'] as const;

/** Dá a cada parceiro uma trilha diferente, pra dar pra ver nenhuma/alguma/todas. */
function trilha(i: number) {
    const detalhe = CAMPANHAS.map((campanha, k) => ({
        campanha,
        status: ESTADOS[(i + k * 2) % ESTADOS.length],
        itens: { rascunho: 0, pendente: 0, aprovado: 0, morto: 0 },
    }));
    const conta = (e: string) => detalhe.filter(d => d.status === e).length;
    return {
        detalhe,
        cidadeConhecida: true,
        campanhasCidade: CAMPANHAS.length,
        naoOfertadas: [],
        noAr: conta('aprovado'),
        semItem: conta('sem item'),
        caiu: conta('caiu'),
        pendente: conta('pendente'),
        aprovado: conta('aprovado'),
        rascunho: conta('rascunho'),
        pendenteDiasMax: null,
    };
}

const LINHAS = SEMENTES.map(([cidade, nome, dias, ped, meta, prio, rel, aval], i) => ({
    estab_id: String(10000 + i),
    estabelecimento: nome,
    cidade,
    status: 'ativo',
    analista: 'THIAGO',
    lancamento: '2026-11-20',
    desempenho: '',
    week_1: ped, week_2: 0, week_3: 0, week_4: 0,
    dias_desde_lancamento: dias,
    total_pedidos: ped,
    pedidos_esperados: meta,
    indice_desempenho: meta > 0 ? ped / meta : 0,
    priority_stars: prio,
    commercial_relevance: rel || undefined,
    total_avaliacoes: aval ?? undefined,
    city_weight: 1,
    isFinished: false,
    pedidos_por_dia: dias > 0 ? ped / dias : 0,
    tendencia_pedidos: 'estavel',
    risco_churn: prio,
    localidade_id: '1',
    promo_resumo: trilha(i),
} as unknown as EnrichedPerformanceRow));

const CTX: ContextoAvaliacao = {
    hoje: new Date(),
    // `false` deixaria todo filtro de promoção pausado e o funil cinza —
    // aqui só queremos ver a mecânica das colunas que não dependem da réplica.
    promoPronto: true,
    crmPronto: true,
    notaPorParceiro: {},
    localidadePorEstab: new Map(LINHAS.map(l => [String(l.estab_id), l.cidade])),
    promoDadoAte: new Date(),
};

function App() {
    const [filtro, setFiltro] = useState<FiltroComposto>(grupoVazio());
    const [sortConfig, setSortConfig] = useState<SortConfig>({ key: 'priority_stars', direction: 'desc' });

    const campos = useMemo(() => camposFiltraveisJornada({ isCD: false, campanhas: CAMPANHAS }), []);
    const resultado = useMemo(
        () => aplicarFiltroComposto(LINHAS, filtro, campos, CTX),
        [filtro, campos],
    );

    const dados = useMemo(() => {
        const { key, direction } = sortConfig ?? { key: 'priority_stars', direction: 'desc' };
        const sinal = direction === 'asc' ? 1 : -1;
        return [...resultado.linhas].sort((a, b) => {
            const va = (a as unknown as Record<string, unknown>)[key];
            const vb = (b as unknown as Record<string, unknown>)[key];
            if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * sinal;
            return String(va ?? '').localeCompare(String(vb ?? ''), 'pt-BR') * sinal;
        });
    }, [resultado.linhas, sortConfig]);

    const requestSort = (key: string) =>
        setSortConfig(c => (c?.key === key ? { key, direction: c.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: 'desc' }));

    const api = { filtro, setFiltro, campos, pool: LINHAS, ctx: CTX };

    return (
        <div className="flex h-screen flex-col bg-white dark:bg-slate-900">
            <FilterBar
                filtro={filtro} setFiltro={setFiltro} campos={campos} pool={LINHAS} ctx={CTX}
                exibidos={dados.length} total={LINHAS.length} abaLabel="1 a 7 dias"
            />
            <div className="flex flex-1 flex-col min-h-0 overflow-hidden">
                <PerformanceTable
                    data={dados}
                    sortConfig={sortConfig}
                    requestSort={requestSort}
                    onRowClick={r => console.log('[preview] abrir', r.estabelecimento)}
                    colunaFiltro={api}
                    vazio={{ titulo: 'Nenhum parceiro', descricao: 'Nenhuma linha passou nos filtros de coluna.' }}
                />
            </div>
        </div>
    );
}

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <AuthProvider>
            <CityFocusProvider>
                <App />
            </CityFocusProvider>
        </AuthProvider>
    </StrictMode>,
);
