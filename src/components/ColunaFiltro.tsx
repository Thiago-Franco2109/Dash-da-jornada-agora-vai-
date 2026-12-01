import { useEffect, useMemo, useRef, useState } from 'react';
import type { EnrichedPerformanceRow } from '../utils/calculations';
import type { CampoFiltravel, OpcaoCampo } from '../config/camposFiltraveis';
import {
    ARIDADE,
    ROTULO_OPERADOR,
    novoId,
    type CondicaoFiltro,
    type FiltroComposto,
    type Operador,
} from '../config/filtrosJornada';
import { aplicarFiltroComposto, type ContextoAvaliacao } from '../utils/avaliarFiltro';

/**
 * Funil no cabeçalho da coluna — a porta do Sheets para o filtro que já existe.
 *
 * A regra que faz isso não virar bagunça: o funil NÃO guarda estado próprio.
 * Ele escreve uma condição no mesmo `FiltroComposto` da barra de cima, então
 * todo filtro aberto aqui aparece como chip lá — nunca existe uma tabela
 * recortada por algo que não está escrito em lugar nenhum.
 *
 * Campo de seleção abre lista de valores com contagem (como no Sheets).
 * Campo numérico abre operador + valor: "pelo menos 4" não cabe em checkbox.
 */

export interface ColunaFiltroApi {
    filtro: FiltroComposto;
    setFiltro: (f: FiltroComposto) => void;
    campos: CampoFiltravel[];
    pool: EnrichedPerformanceRow[];
    ctx: ContextoAvaliacao;
}

function opcoesDoCampo(campo: CampoFiltravel, pool: EnrichedPerformanceRow[]): OpcaoCampo[] {
    if (!campo.opcoes) return [];
    return typeof campo.opcoes === 'function' ? campo.opcoes(pool) : campo.opcoes;
}

/** Condição desta coluna, se houver. */
function condicaoDe(filtro: FiltroComposto, campoId: string): CondicaoFiltro | undefined {
    return filtro.itens.find((i): i is CondicaoFiltro => i.tipo === 'condicao' && i.campoId === campoId);
}

/** Troca (ou remove) a condição desta coluna preservando id e origem. */
function escrever(api: ColunaFiltroApi, campoId: string, nova: Pick<CondicaoFiltro, 'operador' | 'valor'> | null) {
    const atual = condicaoDe(api.filtro, campoId);
    const restantes = api.filtro.itens.filter(i => !(i.tipo === 'condicao' && i.campoId === campoId));
    api.setFiltro({
        ...api.filtro,
        itens: nova
            ? [...restantes, { tipo: 'condicao', id: atual?.id ?? novoId(), campoId, origem: atual?.origem, ...nova }]
            : restantes,
    });
}

/* ────────────────────────── Menu de seleção ────────────────────────── */

function MenuSelecao({ campo, api, onFechar }: { campo: CampoFiltravel; api: ColunaFiltroApi; onFechar: () => void }) {
    const atual = condicaoDe(api.filtro, campo.id);

    // Contagem honesta: conta sobre o que passou nas OUTRAS condições, igual ao
    // Sheets. Contar sobre o pool cru mostraria "Muriaé 12" numa tela que só
    // tem 3 de Muriaé por causa do gestor.
    const { valores, semValor } = useMemo(() => {
        const semEsta: FiltroComposto = {
            ...api.filtro,
            itens: api.filtro.itens.filter(i => !(i.tipo === 'condicao' && i.campoId === campo.id)),
        };
        const base = aplicarFiltroComposto(api.pool, semEsta, api.campos, api.ctx).linhas;
        const rotulos = new Map(opcoesDoCampo(campo, api.pool).map(o => [o.valor, o.rotulo]));
        const contagem = new Map<string, number>();
        let vazios = 0;
        for (const row of base) {
            const bruto = campo.valor(row, api.ctx);
            if (bruto === null || bruto === undefined || String(bruto).trim() === '') { vazios++; continue; }
            const v = String(bruto);
            contagem.set(v, (contagem.get(v) ?? 0) + 1);
        }
        const lista = [...contagem.entries()]
            .map(([valor, n]) => ({ valor, rotulo: rotulos.get(valor) ?? valor, n }))
            .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
        return { valores: lista, semValor: vazios };
    }, [campo, api]);

    const inicial = useMemo(() => {
        if (!atual) return new Set(valores.map(v => v.valor));
        if (atual.valor.tipo === 'lista') return new Set(atual.valor.itens);
        if (atual.valor.tipo === 'texto') return new Set([atual.valor.texto]);
        return new Set(valores.map(v => v.valor));
    }, [atual, valores]);

    const [sel, setSel] = useState<Set<string>>(inicial);
    const [busca, setBusca] = useState('');

    const visiveis = valores.filter(v => v.rotulo.toLowerCase().includes(busca.toLowerCase()));
    const alternar = (v: string) => {
        const n = new Set(sel);
        if (n.has(v)) n.delete(v); else n.add(v);
        setSel(n);
    };

    const aplicar = () => {
        // Tudo marcado = sem filtro. É o que o Sheets faz, e evita que "marquei
        // tudo" vire um `é um de` que ainda assim derruba quem não tem valor.
        if (sel.size === valores.length) escrever(api, campo.id, null);
        else if (sel.size === 1) escrever(api, campo.id, { operador: 'e', valor: { tipo: 'texto', texto: [...sel][0] } });
        else escrever(api, campo.id, { operador: 'e_um_de', valor: { tipo: 'lista', itens: [...sel] } });
        onFechar();
    };

    return (
        <>
            <div className="p-2">
                <input
                    autoFocus value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar valor…"
                    className="w-full h-7 px-2 text-xs rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 outline-none focus:ring-2 focus:ring-primary/20"
                />
                <div className="flex gap-3 mt-1.5 text-[11px]">
                    <button onClick={() => setSel(new Set(valores.map(v => v.valor)))} className="text-primary font-semibold hover:underline">Tudo</button>
                    <button onClick={() => setSel(new Set())} className="text-primary font-semibold hover:underline">Nada</button>
                </div>
            </div>
            <div className="max-h-52 overflow-y-auto px-1.5">
                {visiveis.map(o => (
                    <label key={o.valor} className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer">
                        <input
                            type="checkbox" checked={sel.has(o.valor)} onChange={() => alternar(o.valor)}
                            className="size-3.5 rounded border-slate-300 text-primary focus:ring-primary/30"
                        />
                        <span className="flex-1 truncate text-xs text-slate-700 dark:text-slate-200" title={o.rotulo}>{o.rotulo}</span>
                        <span className="text-[10px] font-bold tabular-nums text-slate-400">{o.n}</span>
                    </label>
                ))}
                {visiveis.length === 0 && <p className="px-2 py-4 text-center text-xs text-slate-400">Nenhum valor</p>}
            </div>
            {semValor > 0 && (
                <p className="px-3 pt-2 text-[10px] leading-tight text-slate-400">
                    {semValor} {semValor === 1 ? 'linha fica' : 'linhas ficam'} de fora ao filtrar por aqui — não {semValor === 1 ? 'tem' : 'têm'} valor nesta coluna.
                </p>
            )}
            <Rodape
                podeAplicar={sel.size > 0}
                dica={sel.size === 0 ? 'Marque ao menos um valor' : undefined}
                temFiltro={!!atual}
                onLimpar={() => { escrever(api, campo.id, null); onFechar(); }}
                onAplicar={aplicar}
            />
        </>
    );
}

/* ────────────────────────── Menu numérico ────────────────────────── */

function MenuNumero({ campo, api, onFechar }: { campo: CampoFiltravel; api: ColunaFiltroApi; onFechar: () => void }) {
    const atual = condicaoDe(api.filtro, campo.id);
    const [operador, setOperador] = useState<Operador>(atual?.operador ?? campo.operadores[0]);
    const [a, setA] = useState<string>(() => {
        if (atual?.valor.tipo === 'numero') return String(atual.valor.numero);
        if (atual?.valor.tipo === 'faixa') return String(atual.valor.de);
        if (campo.valorPadrao?.tipo === 'numero') return String(campo.valorPadrao.numero);
        return '0';
    });
    const [b, setB] = useState<string>(atual?.valor.tipo === 'faixa' ? String(atual.valor.ate) : '');

    const ehFaixa = operador === 'entre';
    const valido = ARIDADE[operador] === 0 || (a !== '' && Number.isFinite(Number(a)) && (!ehFaixa || (b !== '' && Number.isFinite(Number(b)))));

    const aplicar = () => {
        if (ARIDADE[operador] === 0) escrever(api, campo.id, { operador, valor: { tipo: 'nenhum' } });
        else if (ehFaixa) escrever(api, campo.id, { operador, valor: { tipo: 'faixa', de: Number(a), ate: Number(b) } });
        else escrever(api, campo.id, { operador, valor: { tipo: 'numero', numero: Number(a) } });
        onFechar();
    };

    return (
        <>
            <div className="p-2 space-y-2">
                <select
                    value={operador} onChange={e => setOperador(e.target.value as Operador)}
                    className="w-full h-8 px-2 text-xs rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 outline-none"
                >
                    {campo.operadores.map(op => <option key={op} value={op}>{ROTULO_OPERADOR[op]}</option>)}
                </select>
                {ARIDADE[operador] > 0 && (
                    <div className="flex items-center gap-2">
                        <input
                            type="number" autoFocus value={a} onChange={e => setA(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter' && valido) aplicar(); }}
                            className="w-full h-8 px-2 text-xs rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 outline-none"
                        />
                        {ehFaixa && (
                            <>
                                <span className="text-xs text-slate-400">e</span>
                                <input
                                    type="number" value={b} onChange={e => setB(e.target.value)}
                                    onKeyDown={e => { if (e.key === 'Enter' && valido) aplicar(); }}
                                    className="w-full h-8 px-2 text-xs rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 outline-none"
                                />
                            </>
                        )}
                    </div>
                )}
                {campo.soLancados && (
                    <p className="text-[10px] leading-tight text-slate-400">Parceiro em pré-lançamento não entra: ele não tem esse número ainda.</p>
                )}
            </div>
            <Rodape
                podeAplicar={valido}
                temFiltro={!!atual}
                onLimpar={() => { escrever(api, campo.id, null); onFechar(); }}
                onAplicar={aplicar}
            />
        </>
    );
}

/* ────────────────────────── Menu booleano ────────────────────────── */

function MenuBooleano({ campo, api, onFechar }: { campo: CampoFiltravel; api: ColunaFiltroApi; onFechar: () => void }) {
    const atual = condicaoDe(api.filtro, campo.id);
    return (
        <div className="p-1.5">
            {(['verdadeiro', 'falso'] as Operador[]).map(op => (
                <button
                    key={op}
                    onClick={() => { escrever(api, campo.id, { operador: op, valor: { tipo: 'nenhum' } }); onFechar(); }}
                    className={`w-full px-2 py-1.5 rounded-lg text-left text-xs ${
                        atual?.operador === op
                            ? 'bg-primary/10 text-primary font-semibold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                >
                    {ROTULO_OPERADOR[op]}
                </button>
            ))}
            {atual && (
                <button
                    onClick={() => { escrever(api, campo.id, null); onFechar(); }}
                    className="w-full px-2 py-1.5 rounded-lg text-left text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                    Limpar
                </button>
            )}
        </div>
    );
}

/** Seção do menu de uma coluna que responde por mais de um campo. */
export interface SecaoColuna {
    titulo: string;
    campoIds: string[];
    /** Mostrada quando a seção está vazia (ex.: campanhas ainda carregando). */
    vazio?: string;
}

/**
 * Coluna como a de Promoções não cabe num campo só: a trilha tem cinco estados
 * e N campanhas. O menu lista as perguntas e entra na escolhida — é o mesmo
 * menu de sempre lá dentro, então o chip que sai é igual ao de qualquer filtro.
 */
function MenuGrupo({ secoes, api, onFechar }: { secoes: SecaoColuna[]; api: ColunaFiltroApi; onFechar: () => void }) {
    const [dentro, setDentro] = useState<string | null>(null);
    const campo = dentro ? api.campos.find(c => c.id === dentro) : undefined;

    if (campo) {
        return (
            <>
                <button
                    onClick={() => setDentro(null)}
                    className="flex w-full items-center gap-1 px-3 pt-2 pb-1 text-[11px] font-semibold text-slate-400 hover:text-primary"
                >
                    <span className="material-symbols-outlined text-[14px] leading-none">chevron_left</span>
                    {campo.rotulo}
                </button>
                {campo.tipo === 'selecao' || campo.tipo === 'texto'
                    ? <MenuSelecao campo={campo} api={api} onFechar={onFechar} />
                    : <MenuNumero campo={campo} api={api} onFechar={onFechar} />}
            </>
        );
    }

    return (
        <div className="max-h-80 overflow-y-auto p-1.5">
            {secoes.map(secao => {
                const campos = secao.campoIds
                    .map(id => api.campos.find(c => c.id === id))
                    .filter((c): c is CampoFiltravel => !!c);
                return (
                    <div key={secao.titulo} className="mb-1 last:mb-0">
                        <p className="px-2 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400">{secao.titulo}</p>
                        {campos.length === 0 && secao.vazio && (
                            <p className="px-2 pb-1 text-[11px] text-slate-400">{secao.vazio}</p>
                        )}
                        {campos.map(c => {
                            const cond = condicaoDe(api.filtro, c.id);
                            return (
                                <button
                                    key={c.id}
                                    onClick={() => setDentro(c.id)}
                                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                                >
                                    <span className="flex-1 truncate">{c.rotulo}</span>
                                    {cond && (
                                        <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                                            {rotuloDoValor(cond)}
                                        </span>
                                    )}
                                    <span className="material-symbols-outlined shrink-0 text-[14px] leading-none text-slate-300">chevron_right</span>
                                </button>
                            );
                        })}
                    </div>
                );
            })}
        </div>
    );
}

/** Resumo curto do que está filtrado, pro chip de dentro do menu. */
function rotuloDoValor(cond: CondicaoFiltro): string {
    const v = cond.valor;
    if (v.tipo === 'texto') return v.texto;
    if (v.tipo === 'lista') return v.itens.length === 1 ? v.itens[0] : `${v.itens.length} valores`;
    if (v.tipo === 'numero') return `${ROTULO_OPERADOR[cond.operador]} ${v.numero}`;
    if (v.tipo === 'faixa') return `${v.de}–${v.ate}`;
    return ROTULO_OPERADOR[cond.operador];
}

function Rodape({ podeAplicar, dica, temFiltro, onLimpar, onAplicar }: {
    podeAplicar: boolean; dica?: string; temFiltro: boolean; onLimpar: () => void; onAplicar: () => void;
}) {
    return (
        <div className="flex items-center justify-between gap-2 p-2 mt-1 border-t border-slate-100 dark:border-slate-700">
            <button
                onClick={onLimpar} disabled={!temFiltro}
                className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 disabled:opacity-40 disabled:cursor-not-allowed"
            >
                Limpar
            </button>
            <button
                onClick={onAplicar} disabled={!podeAplicar} title={dica}
                className="h-7 px-3 rounded-lg bg-primary text-white text-xs font-bold hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed"
            >
                Aplicar
            </button>
        </div>
    );
}

/* ────────────────────────── Cabeçalho ────────────────────────── */

interface ThColunaProps {
    children: React.ReactNode;
    /** Chave de ordenação. Sem ela o cabeçalho não ordena. */
    sortKey?: string;
    /** Campo do catálogo de filtros. Sem ele a coluna não ganha funil. */
    campoId?: string;
    /** Coluna que responde por vários campos (ex.: a trilha de Promoções). */
    secoes?: SecaoColuna[];
    align?: 'left' | 'center';
    /** Padding/largura da célula. Default `px-3`. */
    className?: string;
    title?: string;
    sortAtivo?: 'asc' | 'desc' | null;
    requestSort?: (k: string) => void;
    api?: ColunaFiltroApi;
    aberta?: string | null;
    setAberta?: (v: string | null) => void;
}

export function ThColuna({
    children, sortKey, campoId, secoes, align = 'center', className = 'px-3', title,
    sortAtivo, requestSort, api, aberta, setAberta,
}: ThColunaProps) {
    const ref = useRef<HTMLTableCellElement>(null);
    const idsDoGrupo = secoes?.flatMap(se => se.campoIds) ?? [];
    const chave = campoId ?? (secoes ? `grupo:${idsDoGrupo[0] ?? 'vazio'}` : undefined);
    const campo = api && campoId ? api.campos.find(c => c.id === campoId) : undefined;
    const temMenu = !!api && (!!campo || !!secoes);
    const indisponivel = campo?.disponivel
        ? !campo.disponivel(api!.ctx)
        : secoes
            ? idsDoGrupo.every(id => {
                const c = api?.campos.find(x => x.id === id);
                return !c || (c.disponivel ? !c.disponivel(api!.ctx) : false);
            })
            : false;
    const cond = api && campoId
        ? condicaoDe(api.filtro, campoId)
        : api && secoes
            ? idsDoGrupo.map(id => condicaoDe(api.filtro, id)).find(Boolean)
            : undefined;
    const estaAberta = !!chave && aberta === chave;

    useEffect(() => {
        if (!estaAberta || !setAberta) return;
        const fora = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setAberta(null);
        };
        const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberta(null); };
        document.addEventListener('mousedown', fora);
        document.addEventListener('keydown', esc);
        return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
    }, [estaAberta, setAberta]);

    return (
        <th
            ref={ref}
            scope="col"
            title={title}
            // A célula inteira ordena, como era antes do funil existir — alvo
            // pequeno em cabeçalho de tabela é o tipo de regressão que ninguém
            // reporta, só cansa.
            onClick={sortKey && requestSort ? () => requestSort(sortKey) : undefined}
            className={`group/th relative py-3.5 text-${align} text-xs font-semibold uppercase tracking-wider transition-colors ${
                cond ? 'bg-primary/5 text-primary' : 'text-slate-500 dark:text-slate-400'
            } ${sortKey && requestSort ? 'cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700/50' : ''} ${className}`}
        >
            <div className={`flex items-center gap-1 ${align === 'center' ? 'justify-center' : ''}`}>
                <span>{children}</span>
                {sortAtivo && (
                    <span className="material-symbols-outlined text-[15px] text-primary leading-none">
                        {sortAtivo === 'asc' ? 'arrow_upward' : 'arrow_downward'}
                    </span>
                )}
                {temMenu && chave && setAberta && (
                    <button
                        onClick={e => { e.stopPropagation(); setAberta(estaAberta ? null : chave); }}
                        disabled={indisponivel}
                        title={indisponivel ? (campo?.indisponivelMsg ?? 'Carregando…') : `Filtrar por ${campo?.rotulo ?? title ?? 'esta coluna'}`}
                        className={`shrink-0 rounded p-0.5 leading-none transition-opacity disabled:cursor-not-allowed ${
                            cond || estaAberta
                                ? 'opacity-100 text-primary'
                                : 'opacity-0 focus:opacity-100 group-hover/th:opacity-100 text-slate-400 hover:text-primary'
                        } ${indisponivel ? 'opacity-40' : ''}`}
                    >
                        <span className="material-symbols-outlined text-[15px] leading-none">filter_alt</span>
                    </button>
                )}
            </div>

            {estaAberta && temMenu && api && setAberta && (
                <div
                    onClick={e => e.stopPropagation()}
                    className={`absolute z-40 top-full mt-1 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xl text-left normal-case tracking-normal font-normal ${
                        align === 'center' ? 'left-1/2 -translate-x-1/2' : 'left-0'
                    }`}
                >
                    {campo ? (
                        <>
                            <div className="px-3 pt-2.5 pb-1">
                                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{campo.rotulo}</p>
                                {campo.ajuda && <p className="text-[10px] leading-tight text-slate-400 mt-0.5">{campo.ajuda}</p>}
                            </div>
                            {campo.tipo === 'selecao' || campo.tipo === 'texto' ? (
                                <MenuSelecao campo={campo} api={api} onFechar={() => setAberta(null)} />
                            ) : campo.tipo === 'booleano' ? (
                                <MenuBooleano campo={campo} api={api} onFechar={() => setAberta(null)} />
                            ) : (
                                <MenuNumero campo={campo} api={api} onFechar={() => setAberta(null)} />
                            )}
                        </>
                    ) : (
                        <MenuGrupo secoes={secoes!} api={api} onFechar={() => setAberta(null)} />
                    )}
                </div>
            )}
        </th>
    );
}
