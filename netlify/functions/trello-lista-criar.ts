import type { Handler } from '@netlify/functions';
import { checkOrigin } from './_shared/auth';
import { trelloFetch } from './_shared/trello';

/**
 * Cria uma lista no quadro — POST /1/lists.
 *
 * Existe só pra sincronização do quadro da jornada (ver src/utils/jornadaSync.ts),
 * que precisa das listas espelhando os grupos de trabalho do painel. Criar é a
 * ÚNICA operação de lista que o painel faz: arquivar ou renomear lista alheia
 * mexeria no quadro que o time inteiro usa, e isso fica com gente, não com
 * código. As listas antigas esvaziam sozinhas conforme os cards saem.
 *
 * Idempotente pelo chamador, não aqui: quem chama confere o nome contra as
 * listas que já existem (o Trello aceita duas listas com o mesmo nome de boa).
 *
 * STOPGAP: protegido por checagem de origem (ver _shared/auth.ts).
 */

const jsonHeaders = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const erroHeaders = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };

const TAMANHO_MAX_NOME = 16384;

interface TrelloListaCriada {
    id: string;
    name: string;
    idBoard: string;
}

export const handler: Handler = async (event) => {
    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, headers: erroHeaders, body: JSON.stringify({ ok: false, error: 'Method Not Allowed' }) };
    }

    const origin = checkOrigin(event);
    if (!origin.ok) {
        return { statusCode: origin.status, headers: erroHeaders, body: JSON.stringify({ ok: false, error: origin.error }) };
    }

    let body: { boardId?: unknown; nome?: unknown; pos?: unknown };
    try {
        body = JSON.parse(event.body || '{}');
    } catch {
        return { statusCode: 400, headers: erroHeaders, body: JSON.stringify({ ok: false, error: 'JSON inválido no corpo da requisição' }) };
    }

    const boardId = typeof body.boardId === 'string' ? body.boardId.trim() : '';
    const nome = typeof body.nome === 'string' ? body.nome.trim() : '';
    // Inteiro ou 'top'/'bottom' — a API aceita os dois.
    const pos = typeof body.pos === 'string' || typeof body.pos === 'number' ? String(body.pos) : '';

    if (!boardId) {
        return { statusCode: 400, headers: erroHeaders, body: JSON.stringify({ ok: false, error: 'boardId é obrigatório' }) };
    }
    if (!nome) {
        return { statusCode: 400, headers: erroHeaders, body: JSON.stringify({ ok: false, error: 'nome é obrigatório' }) };
    }
    if (nome.length > TAMANHO_MAX_NOME) {
        return { statusCode: 400, headers: erroHeaders, body: JSON.stringify({ ok: false, error: 'nome muito longo' }) };
    }

    const key = process.env.TRELLO_API_KEY;
    const token = process.env.TRELLO_TOKEN;
    const missing = [['TRELLO_API_KEY', key], ['TRELLO_TOKEN', token]]
        .filter(([, v]) => !v).map(([k]) => k);
    if (missing.length > 0) {
        return {
            statusCode: 500,
            headers: erroHeaders,
            body: JSON.stringify({ ok: false, error: `Variáveis de ambiente ausentes: ${missing.join(', ')}` }),
        };
    }

    try {
        const criada = await trelloFetch<TrelloListaCriada>(
            '/lists',
            key!,
            token!,
            { idBoard: boardId, name: nome, ...(pos ? { pos } : {}) },
            'POST',
        );
        return {
            statusCode: 200,
            headers: jsonHeaders,
            body: JSON.stringify({ ok: true, lista: { id: criada.id, nome: criada.name } }),
        };
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erro desconhecido';
        return { statusCode: 502, headers: erroHeaders, body: JSON.stringify({ ok: false, error: message }) };
    }
};
