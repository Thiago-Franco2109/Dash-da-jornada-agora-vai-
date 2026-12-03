import type { EnrichedPerformanceRow } from './calculations';
import type { AcaoCampanha, AcoesDoParceiro, CrmPartner } from '../types/crm';
import type { PromoStatus } from '../hooks/useStatusOverride';
import { KNOWN_CAMPAIGN_TYPE_IDS, campaignIdFromNome, type CampaignTypeId } from '../config/campaignTypes';
import { getRowCampaignStatus } from '../components/PerformanceTable';
import { acoesVazias } from './jornadaFoco';

/**
 * Converte linhas da jornada (28 dias) no formato que os componentes do CRM
 * esperam, pro CRM Jornada reaproveitar o Kanban sem forkar nada.
 *
 * É o caminho inverso de `indicadorPerformance.ts` (CrmPartner → linha de
 * performance). Aqui a fonte é `enrichedData`, que já tem tudo — inclusive
 * `dias_desde_lancamento`, que o CrmPartner do CRM Promoções não tem.
 */

type ItemState = NonNullable<CrmPartner['campaigns'][CampaignTypeId]['itemState']>;

/**
 * Estado do item daquela campanha, direto do banco (promo_resumo), por campanha.
 *
 * Tem que ser por campanha: `promo_resumo.aprovado` é a soma de TODAS as
 * campanhas, então usá-lo pra decidir Super Promos fazia um parceiro com item
 * aprovado só em "Promo do Dia" aparecer com Super Promos ativa.
 */
function estadoDoItem(row: EnrichedPerformanceRow, campaignId: CampaignTypeId): { itemState: ItemState; pendenteDias: number | null } {
    const entry = row.promo_resumo?.detalhe?.find(d => campaignIdFromNome(d.campanha) === campaignId);
    if (!entry) return { itemState: 'sem_item', pendenteDias: null };
    if (entry.status === 'aprovado') return { itemState: 'aprovado', pendenteDias: null };
    if (entry.status === 'pendente') return { itemState: 'pendente', pendenteDias: entry.dias ?? null };
    if (entry.status === 'rascunho') return { itemState: 'rascunho', pendenteDias: null };
    // 'caiu' (item arquivado/inativo) cai aqui junto com 'sem item': dos dois
    // jeitos não há nada no ar pro cliente, que é o que o kanban mede.
    return { itemState: 'sem_item', pendenteDias: null };
}

/**
 * Em que coluna do kanban o parceiro cai, naquela campanha.
 *
 * A marcação do CS ganha do fato do banco (menos quando já está aprovado):
 * `ofertei` significa que a conversa aconteceu, e o banco não tem como saber
 * disso — o item continua pendente até alguém aprovar. Quem tem item pendente e
 * nenhuma marcação cai em "Não ofertado", que é literalmente verdade: a oferta
 * existe mas nunca foi ofertada ao parceiro.
 */
function statusDaColuna(row: EnrichedPerformanceRow, campaignId: CampaignTypeId, itemState: ItemState): PromoStatus {
    if (itemState === 'aprovado') return 'ativo';
    const marcado = getRowCampaignStatus(row, campaignId);
    if (marcado === 'negado' || marcado === 'ofertei') return marcado;
    return marcado === 'ativo' ? 'aguardando' : marcado;
}

/**
 * As ações de marketing do parceiro somando TODAS as campanhas.
 *
 * O `promo_resumo` já traz isso item a item, mas em contadores (`noAr: 2`) e
 * num `detalhe` que mistura os estados. Aqui vira lista por situação, porque a
 * tela da jornada precisa dizer QUAL campanha está esperando aceite — "tem uma
 * pendente" não diz onde clicar.
 *
 * Campanha marcada como "Não ofertado" no card já saiu do `detalhe` lá
 * (naoOfertadas), então não há o que filtrar de novo aqui.
 */
function acoesDoParceiro(row: EnrichedPerformanceRow): AcoesDoParceiro {
    const resumo = row.promo_resumo;
    if (!resumo) return acoesVazias();

    const acoes: AcoesDoParceiro = {
        noAr: [], pendentes: [], caiu: [], rascunho: [], semItem: [],
        campanhasCidade: resumo.campanhasCidade,
        cidadeConhecida: resumo.cidadeConhecida,
    };
    for (const d of resumo.detalhe ?? []) {
        const item: AcaoCampanha = { campanha: d.campanha, campanhaId: d.campanhaId, dias: d.dias ?? null };
        if (d.status === 'aprovado') acoes.noAr.push(item);
        else if (d.status === 'pendente') acoes.pendentes.push(item);
        else if (d.status === 'caiu') acoes.caiu.push(item);
        else if (d.status === 'rascunho') acoes.rascunho.push(item);
        else acoes.semItem.push(item);
    }
    return acoes;
}

export function enrichedRowToCrmPartner(row: EnrichedPerformanceRow): CrmPartner {
    const id = String(row.estab_id ?? '');

    const campaigns = Object.fromEntries(
        KNOWN_CAMPAIGN_TYPE_IDS.map(campaignId => {
            // Cupom não tem item promocional: o estado dele vem do próprio status.
            if (campaignId === 'cupons_destaque') {
                const status = getRowCampaignStatus(row, campaignId);
                return [campaignId, { status, resumo: '', itemCount: 0, hasActive: status === 'ativo' }];
            }
            const { itemState, pendenteDias } = estadoDoItem(row, campaignId);
            const status = statusDaColuna(row, campaignId, itemState);
            return [campaignId, {
                status,
                resumo: '',
                itemCount: 0,
                hasActive: status === 'ativo',
                itemState,
                pendenteDias,
            }];
        }),
    ) as CrmPartner['campaigns'];

    const promoStatus = campaigns.super_promos.status;
    const cupomStatus = campaigns.cupons_destaque.status;

    return {
        partnerId: id,
        estabId: id,
        cidade: row.cidade,
        estabelecimento: row.estabelecimento,
        statusParceiro: row.status ?? '',
        // GMV é conceito do INDICADOR, não da jornada — o CRM Jornada esconde
        // essa coluna (ver `showGmv` no CrmKanbanBoard).
        indiceGmv: null,
        indiceGmvRaw: '—',
        gmvMesLabel: '',
        campaigns,
        acoes: acoesDoParceiro(row),
        promoResumo: '',
        cupomResumo: '',
        promoItensAtivos: 0,
        cupomCount: 0,
        promoStatus,
        cupomStatus,
        hasPromoAtiva: promoStatus === 'ativo',
        hasCupomAtivo: cupomStatus === 'ativo',
        campaignStatuses: row.campaign_statuses ?? {},
        analista: row.analista,
        logoUrl: row.logo_url,
        // Quem não lançou não tem dia de jornada — o badge "Dia 0/28" mentiria.
        diasDesdeLancamento: row.pre_lancamento ? undefined : row.dias_desde_lancamento,
        pausa: row.onboarding_pausado && row.pausa
            ? { motivo: row.pausa.motivo, previsaoRetorno: row.pausa.previsaoRetorno }
            : undefined,
        preLancamento: row.pre_lancamento && {
            origem: row.pre_lancamento.origem,
            dias: row.pre_lancamento.dias,
            etapa: row.pre_lancamento.etapa,
            diasNaEtapa: row.pre_lancamento.diasNaEtapa,
            cardUrl: row.pre_lancamento.cardUrl,
        },
    };
}

/**
 * Mais perto do dia 28 primeiro — quem tá acabando o prazo aparece no topo.
 * Pré-lançamento vai pro fim: o prazo dele ainda nem começou.
 */
export function jornadaRowsToCrmPartners(rows: EnrichedPerformanceRow[]): CrmPartner[] {
    return rows
        .map(enrichedRowToCrmPartner)
        .sort((a, b) => (b.diasDesdeLancamento ?? -1) - (a.diasDesdeLancamento ?? -1));
}
