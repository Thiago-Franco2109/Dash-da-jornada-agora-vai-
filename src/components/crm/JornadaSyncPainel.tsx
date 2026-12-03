import { useMemo, useState } from 'react';
import type { CrmPartner } from '../../types/crm';
import { useTrelloJornada } from '../../hooks/useTrelloJornada';
import { useCityFocus } from '../../context/CityFocusContext';
import {
    LISTAS_ESPELHO,
    acharLista,
    montarPlanoSync,
    type PlanoSync,
} from '../../utils/jornadaSync';

/**
 * Botão "Sincronizar quadro" + o plano do que vai acontecer.
 *
 * O plano aparece ANTES de qualquer escrita, item a item, e nada acontece sem
 * um segundo clique. Isso não é cerimônia: a sincronização escreve dezenas de
 * vezes num quadro que o time inteiro usa, e o custo de um plano errado
 * executado em silêncio (arquivar 50 cards porque a lista de parceiros não
 * carregou) é alto demais pra confiar num clique só.
 *
 * Ver src/utils/jornadaSync.ts pro que a sincronização faz e, principalmente,
 * pro que ela nunca faz.
 */

interface Props {
    /** A lista COMPLETA da jornada, nunca o recorte filtrado da tela. */
    partners: CrmPartner[];
}

type Fase = 'fechado' | 'plano' | 'rodando' | 'fim';

interface Progresso { feitos: number; total: number; erros: number }

/** Pausa entre escritas: o Trello corta em 100 req / 10s por token. */
const PAUSA_MS = 120;
const pausar = (ms: number) => new Promise(r => setTimeout(r, ms));

function Secao({ titulo, cor, itens }: { titulo: string; cor: string; itens: string[] }) {
    if (itens.length === 0) return null;
    return (
        <div>
            <p className={`text-xs font-bold ${cor} mb-1`}>
                {titulo} <span className="tabular-nums">({itens.length})</span>
            </p>
            <ul className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5 max-h-40 overflow-y-auto pr-1">
                {itens.map((t, i) => <li key={i} className="truncate">· {t}</li>)}
            </ul>
        </div>
    );
}

export default function JornadaSyncPainel({ partners }: Props) {
    const { cards, listas, duplicados, criarCard, moverCard, arquivarCard, criarLista, recarregar, carregado } = useTrelloJornada();
    // O foco "Cidades OKR" recorta o pool da jornada lá em cima (ver
    // enrichedData em App.tsx). Com ele ligado, parceiro de cidade fora do foco
    // simplesmente não existe nesta lista — e o plano leria o card dele como
    // "saiu da janela" e arquivaria. Por isso a sincronização só roda com a
    // base inteira à vista.
    const { okrAtivo } = useCityFocus();
    const [fase, setFase] = useState<Fase>('fechado');
    const [progresso, setProgresso] = useState<Progresso>({ feitos: 0, total: 0, erros: 0 });

    const plano: PlanoSync = useMemo(() => {
        const p = montarPlanoSync(partners, cards, listas, duplicados);
        if (okrAtivo) {
            return {
                ...p, criar: [], mover: [], arquivar: [], listasFaltando: [], total: 0,
                bloqueio: 'O foco "Cidades OKR" está ligado e esconde as outras cidades. Desligue o foco pra sincronizar: com a base recortada, o card de quem está fora do foco seria lido como parceiro fora da janela.',
            };
        }
        return p;
    }, [partners, cards, listas, duplicados, okrAtivo]);

    const executar = async () => {
        setFase('rodando');
        const total = plano.total;
        let feitos = 0;
        let erros = 0;
        const avancar = (ok: boolean) => {
            feitos++;
            if (!ok) erros++;
            setProgresso({ feitos, total, erros });
        };

        // 1. As listas primeiro: sem elas não há pra onde mover nem onde criar.
        //    `pos` sequencial mantém as quatro juntas e na ordem do painel.
        const idPorNome = new Map(listas.map(l => [l.nome, l.id]));
        for (const [i, nome] of plano.listasFaltando.entries()) {
            const id = await criarLista(nome, 1000 + i);
            if (id) idPorNome.set(nome, id);
            avancar(id != null);
            await pausar(PAUSA_MS);
        }
        const resolverLista = (nome: string): string | undefined =>
            idPorNome.get(nome) ?? acharLista(listas, nome)?.id;

        // 2. Cards novos já nascem na lista certa — criar na entrada e mover
        //    depois seria o dobro de escrita pelo mesmo resultado.
        for (const a of plano.criar) {
            const listaId = resolverLista(a.lista);
            avancar(listaId ? await criarCard(a.estabId, a.nome, listaId) : false);
            await pausar(PAUSA_MS);
        }

        // 3. Quem já tem card, no lugar certo.
        for (const m of plano.mover) {
            const listaId = resolverLista(m.para);
            avancar(listaId ? await moverCard(m.cardId, listaId) : false);
            await pausar(PAUSA_MS);
        }

        // 4. Fecha o ciclo de quem saiu da janela.
        for (const a of plano.arquivar) {
            avancar(await arquivarCard(a.cardId));
            await pausar(PAUSA_MS);
        }

        recarregar();
        setFase('fim');
    };

    if (!carregado && fase === 'fechado') return null;

    if (fase === 'fechado') {
        const emDia = plano.total === 0 && !plano.bloqueio;
        return (
            <button
                type="button"
                onClick={() => setFase('plano')}
                className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-primary hover:text-primary transition-colors"
                title="Conferir o que falta pro quadro do Trello espelhar esta tela"
            >
                <span className="material-symbols-outlined text-[16px]">sync</span>
                Sincronizar quadro
                {!emDia && plano.total > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 text-[10px] tabular-nums">
                        {plano.total}
                    </span>
                )}
            </button>
        );
    }

    const fechar = () => { setFase('fechado'); setProgresso({ feitos: 0, total: 0, erros: 0 }); };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={fase === 'rodando' ? undefined : fechar}>
            <div
                className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-lg p-6 space-y-4 max-h-[85vh] overflow-y-auto"
                onClick={e => e.stopPropagation()}
            >
                <div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Sincronizar o quadro da jornada</h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        O quadro passa a espelhar esta tela: card por parceiro da janela, na lista do que está travando.
                        Card nunca é apagado — quem sai da janela é <strong>arquivado</strong>, e arquivar se desfaz no próprio Trello.
                    </p>
                </div>

                {plano.bloqueio ? (
                    <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 rounded-lg p-3">
                        {plano.bloqueio}
                    </p>
                ) : fase === 'rodando' || fase === 'fim' ? (
                    <div className="space-y-2">
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                                className="h-full bg-primary transition-all"
                                style={{ width: `${progresso.total ? (progresso.feitos / progresso.total) * 100 : 100}%` }}
                            />
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                            {fase === 'fim' ? 'Pronto — ' : ''}{progresso.feitos} de {progresso.total} escritas
                            {progresso.erros > 0 && <span className="text-red-600 dark:text-red-400 font-bold"> · {progresso.erros} falharam</span>}
                        </p>
                        {fase === 'fim' && progresso.erros > 0 && (
                            <p className="text-[11px] text-slate-500">
                                As que falharam continuam no plano: abra de novo e rode uma segunda vez.
                            </p>
                        )}
                    </div>
                ) : plano.total === 0 ? (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 rounded-lg p-3">
                        O quadro já está igual à tela. Nada a fazer.
                    </p>
                ) : (
                    <div className="space-y-3">
                        <Secao
                            titulo="Criar lista"
                            cor="text-sky-700 dark:text-sky-400"
                            itens={plano.listasFaltando}
                        />
                        <Secao
                            titulo="Criar card"
                            cor="text-emerald-700 dark:text-emerald-400"
                            itens={plano.criar.map(a => `${a.nome} (${a.cidade}) → ${a.lista}`)}
                        />
                        <Secao
                            titulo="Mover de lista"
                            cor="text-violet-700 dark:text-violet-400"
                            itens={plano.mover.map(m => `${m.nome}: ${m.de} → ${m.para}`)}
                        />
                        <Secao
                            titulo="Arquivar (saiu da janela de 28 dias)"
                            cor="text-amber-700 dark:text-amber-400"
                            itens={plano.arquivar.map(a => `${a.nome} — estava em ${a.lista}`)}
                        />
                        {plano.duplicados.length > 0 && (
                            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
                                <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                                    Parceiro com card repetido <span className="tabular-nums">({plano.duplicados.length})</span>
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                                    Fora da sincronização de propósito: qual dos cards sobrevive é decisão sua.
                                </p>
                                <ul className="text-[11px] space-y-0.5">
                                    {plano.duplicados.map(d => (
                                        <li key={d.estabId} className="truncate">
                                            · {d.estabId} — {d.cards.length} cards:{' '}
                                            {d.cards.map((c, i) => (
                                                <a key={c.cardId} href={c.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                                                    {c.lista || 'sem lista'}{i < d.cards.length - 1 ? ', ' : ''}
                                                </a>
                                            ))}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                        <p className="text-[11px] text-slate-400">
                            As listas antigas do quadro continuam onde estão — elas esvaziam conforme os cards saem.
                            Nenhuma é arquivada ou renomeada por aqui.
                        </p>
                    </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                    <button
                        type="button"
                        onClick={fechar}
                        disabled={fase === 'rodando'}
                        className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-40"
                    >
                        {fase === 'fim' ? 'Fechar' : 'Cancelar'}
                    </button>
                    {fase === 'plano' && plano.total > 0 && !plano.bloqueio && (
                        <button
                            type="button"
                            onClick={executar}
                            className="px-4 py-2 text-sm font-bold text-white bg-primary hover:bg-primary/90 rounded-lg transition-colors"
                        >
                            Aplicar {plano.total} {plano.total === 1 ? 'mudança' : 'mudanças'}
                        </button>
                    )}
                </div>

                {fase === 'plano' && (
                    <p className="text-[10px] text-slate-400 text-center">
                        Listas do espelho: {LISTAS_ESPELHO.join(' · ')}
                    </p>
                )}
            </div>
        </div>
    );
}
