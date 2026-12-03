import type { Handler } from '@netlify/functions';
import { checkOrigin } from './_shared/auth';
import { trelloFetch } from './_shared/trello';

/**
 * Edita campos do card — `due`, `dueComplete`, a capa, a LISTA e o arquivamento,
 * via PUT /1/cards/{id}.
 *
 * Os três juntos existem por causa do fecho da captação: o Trello promove a
 * imagem anexada a CAPA do card sozinho, e o fluxo manual era tirar a capa,
 * pôr a data do dia e marcar como concluído. Como é sempre a mesma tripla,
 * vai numa chamada só.
 *
 * Capa sai com `idAttachmentCover: ''` — é o jeito de limpar por este
 * endpoint, já que não existe "remover capa" próprio. Mesmo padrão de escrita de trello-card-comentar.ts
 * (primeiro write do projeto): token já tem permissão, sem confirmação
 * extra além do STOPGAP de origem, porque é o usuário decidindo o valor
 * na hora, não uma escrita automática/em lote.
 *
 * PUT /1/cards/{id} aceita due="" pra LIMPAR o prazo (testado: é o valor
 * documentado da API pra remover due date por esse endpoint) — por isso
 * `due: null` no body vira due="" na chamada, em vez de omitir o campo.
 *
 * `idList` e `closed` entraram pra sincronização do quadro da jornada (ver
 * src/utils/jornadaSync.ts): sem mover de lista, o painel só sabia escrever
 * campo personalizado, e o card ficava onde alguém largou meses atrás. E sem
 * `closed`, card de parceiro que passou do dia 28 nunca saía do quadro — a
 * lista "Chegou ao fim dos 28D" estava com zero cards enquanto 13 cards
 * vencidos ocupavam as listas de trabalho (medido em 03/12/2026).
 *
 * `closed` ARQUIVA, não apaga: no Trello arquivar é reversível pela própria
 * interface, e é por isso que a sincronização pode fazer isso sozinha — apagar
 * card nunca entra aqui.
 *
 * STOPGAP: protegido por checagem de origem (ver _shared/auth.ts).
 */

const jsonHeaders = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const erroHeaders = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };

interface TrelloCardAtualizado {
    id: string;
    due: string | null;
    dueComplete: boolean;
    idList: string;
    closed: boolean;
}

export const handler: Handler = async (event) => {
    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, headers: erroHeaders, body: JSON.stringify({ ok: false, error: 'Method Not Allowed' }) };
    }

    const origin = checkOrigin(event);
    if (!origin.ok) {
        return { statusCode: origin.status, headers: erroHeaders, body: JSON.stringify({ ok: false, error: origin.error }) };
    }

    let body: {
        cardId?: unknown; due?: unknown; dueComplete?: unknown; limparCapa?: unknown;
        idList?: unknown; closed?: unknown;
    };
    try {
        body = JSON.parse(event.body || '{}');
    } catch {
        return { statusCode: 400, headers: erroHeaders, body: JSON.stringify({ ok: false, error: 'JSON inválido no corpo da requisição' }) };
    }

    const cardId = typeof body.cardId === 'string' ? body.cardId.trim() : '';
    if (!cardId) {
        return { statusCode: 400, headers: erroHeaders, body: JSON.stringify({ ok: false, error: 'cardId é obrigatório' }) };
    }

    // `due` deixou de ser obrigatório (antes era o único campo): quem só quer
    // tirar a capa não deve ser forçado a mexer no prazo. Mas pelo menos um
    // campo tem que vir, senão a chamada não faria nada.
    const temDue = 'due' in body;
    // `null` (limpar o prazo) e string vazia são a mesma coisa pra API; o
    // typeof aqui também estreita o unknown pro trelloFetch, que só aceita string.
    const dueParam = typeof body.due === 'string' ? body.due : '';
    const temDueComplete = typeof body.dueComplete === 'boolean';
    const limparCapa = body.limparCapa === true;
    const idList = typeof body.idList === 'string' ? body.idList.trim() : '';
    const temClosed = typeof body.closed === 'boolean';

    if (temDue && body.due !== null && typeof body.due !== 'string') {
        return { statusCode: 400, headers: erroHeaders, body: JSON.stringify({ ok: false, error: 'due deve ser ISO 8601 ou null pra limpar' }) };
    }
    if (typeof body.due === 'string' && Number.isNaN(new Date(body.due).getTime())) {
        return { statusCode: 400, headers: erroHeaders, body: JSON.stringify({ ok: false, error: 'due inválido' }) };
    }
    if (!temDue && !temDueComplete && !limparCapa && !idList && !temClosed) {
        return { statusCode: 400, headers: erroHeaders, body: JSON.stringify({ ok: false, error: 'nada a editar (due, dueComplete, limparCapa, idList ou closed)' }) };
    }

    const key = process.env.TRELLO_API_KEY;
    const token = process.env.TRELLO_TOKEN;

    const missing = [
        ['TRELLO_API_KEY', key],
        ['TRELLO_TOKEN', token],
    ].filter(([, v]) => !v).map(([k]) => k);

    if (missing.length > 0) {
        return {
            statusCode: 500,
            headers: erroHeaders,
            body: JSON.stringify({ ok: false, error: `Variáveis de ambiente ausentes: ${missing.join(', ')}` }),
        };
    }

    try {
        const atualizado = await trelloFetch<TrelloCardAtualizado>(
            `/cards/${cardId}`,
            key!,
            token!,
            {
                ...(temDue ? { due: dueParam } : {}),
                ...(temDueComplete ? { dueComplete: String(body.dueComplete) } : {}),
                ...(limparCapa ? { idAttachmentCover: '' } : {}),
                ...(idList ? { idList } : {}),
                ...(temClosed ? { closed: String(body.closed) } : {}),
                fields: 'due,dueComplete,idList,closed',
            },
            'PUT',
        );

        return {
            statusCode: 200,
            headers: jsonHeaders,
            body: JSON.stringify({
                ok: true,
                due: atualizado.due,
                dueComplete: atualizado.dueComplete,
                idList: atualizado.idList,
                closed: atualizado.closed,
            }),
        };
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erro desconhecido';
        return {
            statusCode: 502,
            headers: erroHeaders,
            body: JSON.stringify({ ok: false, error: message }),
        };
    }
};
