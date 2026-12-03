import type { CrmPartner } from '../types/crm';
import type { CardJornada } from '../hooks/useTrelloJornada';
import { GRUPOS_FOCO, focoDoParceiro, type GrupoFoco } from './jornadaFoco';

/**
 * SINCRONIZAÇÃO DO QUADRO: o painel vira a fonte, o quadro vira o espelho.
 *
 * O quadro `[SC] Onboarding e Jornada` tinha 11 listas de ETAPA DE
 * RELACIONAMENTO mantidas à mão, enquanto o painel gravava campo personalizado.
 * Dois eixos que não se cruzam: arrastar no painel não movia o card, mover o
 * card não mudava o painel. O resultado, medido em 03/12/2026: 51 cards abertos
 * para 59 parceiros na janela, com só 27 em comum — 32 parceiros sem card
 * nenhum e 13 cards de quem já tinha passado do dia 28 ocupando as listas de
 * trabalho, enquanto "Chegou ao fim dos 28D" estava zerada.
 *
 * A divisão de trabalho que isto assume:
 *   - o BANCO diz quem está na janela e o que trava (ver jornadaFoco.ts);
 *   - o PAINEL cria, move e arquiva o card;
 *   - o CS escreve no card o que ouviu, e nunca move card.
 *
 * O que esta sincronização NUNCA faz, de propósito:
 *   - apagar card (arquivar é reversível pela interface do Trello; apagar não);
 *   - arquivar ou renomear lista antiga (elas esvaziam sozinhas, e mexer no
 *     quadro que o time inteiro usa é decisão de gente);
 *   - escolher qual card sobrevive quando o parceiro tem dois (vai pro
 *     relatório, não pra execução);
 *   - encostar em card de pré-lançamento ou de parceiro pausado.
 */

/** A lista do quadro que espelha cada grupo de trabalho do painel. */
export const LISTA_DO_GRUPO: Record<GrupoFoco, string> = {
    aceite: 'Esperando o parceiro aceitar',
    caiu: 'Saiu do ar',
    criar: 'Sem oferta criada',
};

/** Onde fica quem já tem ação no ar — o resultado, não a fila. */
export const LISTA_NO_AR = 'Ação no ar';

/** As 4 listas que o espelho precisa, na ordem em que devem aparecer. */
export const LISTAS_ESPELHO: string[] = [
    ...GRUPOS_FOCO.map(g => LISTA_DO_GRUPO[g.id]),
    LISTA_NO_AR,
];

function normalizar(nome: string): string {
    return nome
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

export interface ListaDoQuadro { id: string; nome: string }

export interface AcaoCriar {
    estabId: string;
    nome: string;
    cidade: string;
    /** Nome da lista de destino. */
    lista: string;
}

export interface AcaoMover {
    estabId: string;
    nome: string;
    cardId: string;
    de: string;
    para: string;
}

export interface AcaoArquivar {
    estabId: string;
    nome: string;
    cardId: string;
    lista: string;
}

export interface Duplicado {
    estabId: string;
    cards: { cardId: string; lista: string; url: string }[];
}

export interface PlanoSync {
    criar: AcaoCriar[];
    mover: AcaoMover[];
    arquivar: AcaoArquivar[];
    /** Listas do espelho que ainda não existem no quadro. */
    listasFaltando: string[];
    duplicados: Duplicado[];
    /** Soma do que será escrito no Trello. */
    total: number;
    /**
     * Por que o plano está vazio, quando está. Plano vazio por dado faltando e
     * plano vazio por quadro em dia são a MESMA tela e exigências opostas —
     * sincronizar com a lista de parceiros ainda carregando arquivaria o quadro
     * inteiro.
     */
    bloqueio: string | null;
}

/** Onde este parceiro deveria estar hoje. null = o painel não opina sobre ele. */
function listaDesejada(row: CrmPartner): string | null {
    if (row.preLancamento || row.pausa) return null;
    if (!row.acoes?.cidadeConhecida) return null;
    if (row.acoes.noAr.length > 0) return LISTA_NO_AR;
    const foco = focoDoParceiro(row);
    if (!foco) return null;   // cidade sem campanha rodando: não é fila
    return LISTA_DO_GRUPO[foco.grupo];
}

/**
 * O que precisa acontecer no quadro pra ele espelhar a tela.
 *
 * `partners` tem que ser a lista COMPLETA da jornada, nunca o recorte filtrado
 * por cidade ou gestor: card de parceiro fora do recorte seria lido como
 * "parceiro que saiu da janela" e iria pro arquivamento.
 */
export function montarPlanoSync(
    partners: CrmPartner[],
    cards: Record<string, CardJornada>,
    listas: ListaDoQuadro[],
    duplicadosBrutos: Record<string, { cardId: string; lista: string; url: string }[]> = {},
): PlanoSync {
    const vazio: PlanoSync = {
        criar: [], mover: [], arquivar: [], listasFaltando: [], duplicados: [], total: 0, bloqueio: null,
    };

    if (partners.length === 0) {
        return { ...vazio, bloqueio: 'A lista da jornada ainda não carregou — sem ela, todo card viraria candidato a arquivar.' };
    }
    if (listas.length === 0) {
        return { ...vazio, bloqueio: 'O quadro do Trello não respondeu. Tente de novo em instantes.' };
    }

    const nomesExistentes = new Set(listas.map(l => normalizar(l.nome)));
    const listasFaltando = LISTAS_ESPELHO.filter(n => !nomesExistentes.has(normalizar(n)));

    const criar: AcaoCriar[] = [];
    const mover: AcaoMover[] = [];
    const naJornada = new Set<string>();

    for (const row of partners) {
        const estabId = String(row.estabId ?? '');
        if (!estabId) continue;
        // Todo parceiro da janela conta como "conhecido", inclusive o que o
        // painel não opina sobre (pré-lançamento, pausado): é isso que impede o
        // card dele de ser arquivado logo abaixo.
        naJornada.add(estabId);

        const destino = listaDesejada(row);
        if (!destino) continue;

        const card = cards[estabId];
        if (!card) {
            criar.push({ estabId, nome: row.estabelecimento, cidade: row.cidade, lista: destino });
            continue;
        }
        if (normalizar(card.lista) !== normalizar(destino)) {
            mover.push({ estabId, nome: row.estabelecimento, cardId: card.cardId, de: card.lista || '—', para: destino });
        }
    }

    // Card que sobrou: o parceiro saiu da janela de 28 dias. Arquivar é o que
    // fecha o ciclo — sem isso o quadro só cresce e as listas de trabalho
    // deixam de significar trabalho.
    const arquivar: AcaoArquivar[] = [];
    for (const [estabId, card] of Object.entries(cards)) {
        if (naJornada.has(estabId)) continue;
        arquivar.push({ estabId, nome: card.nome, cardId: card.cardId, lista: card.lista || '—' });
    }

    const duplicados: Duplicado[] = Object.entries(duplicadosBrutos)
        .map(([estabId, cs]) => ({ estabId, cards: cs }))
        .sort((a, b) => b.cards.length - a.cards.length);

    return {
        criar: criar.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        mover: mover.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        arquivar: arquivar.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        listasFaltando,
        duplicados,
        total: criar.length + mover.length + arquivar.length + listasFaltando.length,
        bloqueio: null,
    };
}

/** A lista do quadro com este nome, se existir. */
export function acharLista(listas: ListaDoQuadro[], nome: string): ListaDoQuadro | undefined {
    const alvo = normalizar(nome);
    return listas.find(l => normalizar(l.nome) === alvo);
}
