import type { AcaoCampanha, AcoesDoParceiro, CrmPartner } from '../types/crm';

/**
 * A JORNADA FAZ UMA PERGUNTA SÓ: o parceiro que acabou de lançar tem alguma
 * ação de marketing no ar?
 *
 * Quando não tem, o que trava é uma de três coisas — e cada uma pede uma ação
 * diferente do CS. Juntá-las numa coluna só ("sem promoção") é o que fazia a
 * tela anunciar "29 pra ativar" sem dizer o que fazer com nenhum dos 29: o
 * número misturava quem está a uma ligação de ativar com quem nunca teve oferta
 * montada.
 *
 * Medido na réplica em 03/12/2026, nos 59 parceiros de marketplace lançados nos
 * últimos 28 dias: 41 já tinham ação no ar. Dos 18 que não tinham, 8 estavam
 * com oferta pronta esperando o aceite, 6 tinham item aprovado que foi
 * desligado e 3 nunca tiveram oferta nenhuma (o 19º já havia cancelado o
 * contrato).
 *
 * "Ação" aqui é ITEM PROMOCIONAL de campanha. Cupom não entra: não é item
 * promocional, sai de `cupom_desconto` e é outro lever.
 */

export type GrupoFoco = 'aceite' | 'caiu' | 'criar';

export interface GrupoFocoMeta {
    id: GrupoFoco;
    titulo: string;
    /** O que fazer com essa lista, no imperativo. Vira o subtítulo do grupo. */
    acao: string;
    icone: string;
    /** Cor do cabeçalho do grupo: de quem é a bola. */
    cor: string;
    anel: string;
}

/**
 * Ordem = o que rende primeiro. Quem já tem oferta montada e esperando aceite
 * está a uma ligação do resultado; quem nunca teve oferta exige trabalho de CMS
 * antes de qualquer conversa.
 */
export const GRUPOS_FOCO: GrupoFocoMeta[] = [
    {
        id: 'aceite',
        titulo: 'Esperando o parceiro aceitar',
        acao: 'Ligar e pedir pra aceitar — a oferta já está pronta no painel dele.',
        icone: 'hourglass_top',
        cor: 'text-amber-700 dark:text-amber-400',
        anel: 'ring-amber-200 dark:ring-amber-500/30 bg-amber-50/60 dark:bg-amber-500/5',
    },
    {
        id: 'caiu',
        titulo: 'Saiu do ar',
        acao: 'Reativar — ele já disse sim uma vez e alguém desligou o item.',
        icone: 'history_toggle_off',
        cor: 'text-rose-700 dark:text-rose-400',
        anel: 'ring-rose-200 dark:ring-rose-500/30 bg-rose-50/60 dark:bg-rose-500/5',
    },
    {
        id: 'criar',
        titulo: 'Sem oferta criada',
        acao: 'Montar a oferta no CMS antes de ligar — não há o que ofertar ainda.',
        icone: 'add_circle',
        cor: 'text-slate-700 dark:text-slate-300',
        anel: 'ring-slate-200 dark:ring-slate-600 bg-slate-50/60 dark:bg-slate-800/40',
    },
];

export function metaDoGrupo(id: GrupoFoco): GrupoFocoMeta {
    return GRUPOS_FOCO.find(g => g.id === id) ?? GRUPOS_FOCO[2];
}

export interface FocoDoParceiro {
    grupo: GrupoFoco;
    /** As campanhas naquela situação — o card diz QUAL, não só que existe uma. */
    campanhas: AcaoCampanha[];
    /** A espera mais longa, em dias. Só o grupo 'aceite' tem. */
    diasEsperando: number | null;
}

/** A espera mais longa entre as campanhas. null quando nenhuma tem data. */
function esperaMaxima(campanhas: AcaoCampanha[]): number | null {
    let max: number | null = null;
    for (const c of campanhas) {
        if (c.dias == null) continue;
        max = max == null ? c.dias : Math.max(max, c.dias);
    }
    return max;
}

/**
 * Por que este parceiro não tem ação no ar — ou null quando ele não é trabalho.
 *
 * Fica FORA da lista (null) quem:
 *  - já tem ação no ar: é o resultado, não a fila;
 *  - não lançou ainda: o relógio dos 28 dias nem começou;
 *  - está com o onboarding pausado: já avisou que está parado, cobrar é ruído;
 *  - não tem cidade conhecida: sem saber que campanhas rodam na praça dele,
 *    "sem oferta" seria acusação sem base.
 */
export function focoDoParceiro(row: CrmPartner): FocoDoParceiro | null {
    const a = row.acoes;
    if (!a || !a.cidadeConhecida) return null;
    if (row.preLancamento || row.pausa) return null;
    if (a.noAr.length > 0) return null;

    if (a.pendentes.length > 0) {
        return { grupo: 'aceite', campanhas: a.pendentes, diasEsperando: esperaMaxima(a.pendentes) };
    }
    if (a.caiu.length > 0) {
        return { grupo: 'caiu', campanhas: a.caiu, diasEsperando: null };
    }
    // Rascunho primeiro: item começado e nunca publicado é trabalho pela metade,
    // mais perto de virar oferta do que uma campanha em branco.
    const criar = [...a.rascunho, ...a.semItem];
    if (criar.length > 0) {
        return { grupo: 'criar', campanhas: criar, diasEsperando: null };
    }
    // Cidade conhecida, nenhuma campanha em nenhum estado: a praça não roda
    // campanha nenhuma hoje. Não é falha do CS.
    return null;
}

export interface LinhaFoco {
    row: CrmPartner;
    foco: FocoDoParceiro;
}

export interface GrupoComParceiros {
    meta: GrupoFocoMeta;
    linhas: LinhaFoco[];
}

/**
 * Mais perto do dia 28 primeiro — quem está acabando o prazo é quem some da
 * janela se ninguém agir hoje. Empate desempata pela espera mais longa.
 */
function ordenar(a: LinhaFoco, b: LinhaFoco): number {
    const dia = (b.row.diasDesdeLancamento ?? 0) - (a.row.diasDesdeLancamento ?? 0);
    if (dia !== 0) return dia;
    return (b.foco.diasEsperando ?? 0) - (a.foco.diasEsperando ?? 0);
}

export function agruparFoco(partners: CrmPartner[]): GrupoComParceiros[] {
    const mapa = new Map<GrupoFoco, LinhaFoco[]>(GRUPOS_FOCO.map(g => [g.id, []]));
    for (const row of partners) {
        const foco = focoDoParceiro(row);
        if (!foco) continue;
        mapa.get(foco.grupo)!.push({ row, foco });
    }
    return GRUPOS_FOCO.map(meta => ({ meta, linhas: (mapa.get(meta.id) ?? []).sort(ordenar) }));
}

export interface ContagemFoco {
    /** Lançados, com cidade conhecida e operando — o denominador honesto. */
    naJornada: number;
    comAcao: number;
    semAcao: number;
    /** Entre os sem ação, quantos já passaram do dia 22. */
    urgentes: number;
    preLancamento: number;
    pausados: number;
    /** Lançados sem localidade na réplica: não dá pra dizer se falta ou não. */
    semCidade: number;
}

export function contarFoco(partners: CrmPartner[]): ContagemFoco {
    const c: ContagemFoco = {
        naJornada: 0, comAcao: 0, semAcao: 0, urgentes: 0,
        preLancamento: 0, pausados: 0, semCidade: 0,
    };
    for (const row of partners) {
        if (row.preLancamento) { c.preLancamento++; continue; }
        if (row.pausa) { c.pausados++; continue; }
        if (!row.acoes?.cidadeConhecida) { c.semCidade++; continue; }
        c.naJornada++;
        if (row.acoes.noAr.length > 0) { c.comAcao++; continue; }
        if (focoDoParceiro(row)) {
            c.semAcao++;
            if ((row.diasDesdeLancamento ?? 0) >= 22) c.urgentes++;
        } else {
            // Cidade sem campanha nenhuma rodando: não tem ação no ar e também
            // não há o que ofertar. Conta como atendido pra não virar cobrança.
            c.comAcao++;
        }
    }
    return c;
}

/** As campanhas, por nome, legíveis num chip. */
export function nomesDasCampanhas(campanhas: AcaoCampanha[], limite = 2): string {
    const nomes = campanhas.map(c => c.campanha);
    if (nomes.length <= limite) return nomes.join(' · ');
    return `${nomes.slice(0, limite).join(' · ')} +${nomes.length - limite}`;
}

/** Resumo vazio — parceiro cujo `promo_resumo` ainda não chegou. */
export function acoesVazias(): AcoesDoParceiro {
    return {
        noAr: [], pendentes: [], caiu: [], rascunho: [], semItem: [],
        campanhasCidade: 0, cidadeConhecida: false,
    };
}
