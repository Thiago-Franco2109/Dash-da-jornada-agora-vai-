import type { PromoStatus } from '../hooks/useStatusOverride';
import type { CampaignSheetInfo, CampaignStatuses, CampaignTypeId } from '../config/campaignTypes';

export interface CrmPartnerNote {
    partnerId: string;
    notes: string;
    lastContact: string | null;
    nextFollowUp: string | null;
    updatedAt: string;
}

export type CrmPipelineStage = 'all' | 'aguardando' | 'ofertei' | 'negado' | 'inativo' | 'ativo';

/** Uma campanha na situação em que ela está para um parceiro. */
export interface AcaoCampanha {
    campanha: string;
    /** `campanha_promocao.id` — monta o link do CMS. undefined = campanha fora da lista vigente. */
    campanhaId?: number;
    /** Dias que a oferta pendente espera pelo parceiro. null = sem data no banco. */
    dias: number | null;
}

/**
 * Ações de marketing do parceiro somando TODAS as campanhas.
 *
 * `campaigns` responde "como está a Super Promos?". A jornada pergunta outra
 * coisa — "esse parceiro novo tem ALGUMA ação no ar?" — e nenhuma entrada por
 * campanha responde isso sozinha: era por isso que a tela mostrava "29 pra
 * ativar" quando o trabalho real eram 17 parceiros.
 *
 * Vem do `promo_resumo` (item a item do banco), então só o CRM Jornada
 * preenche. Cupom fica de fora de propósito: não é item promocional, tem fonte
 * própria (`cupom_desconto`) e lever diferente.
 */
export interface AcoesDoParceiro {
    /** Campanhas com item aprovado e visível pro cliente agora. */
    noAr: AcaoCampanha[];
    /** Oferta pronta no painel do parceiro, esperando ele aceitar. */
    pendentes: AcaoCampanha[];
    /** Só restou item arquivado/inativo: já esteve no ar e saiu. */
    caiu: AcaoCampanha[];
    /** Item começado no CMS e nunca publicado. */
    rascunho: AcaoCampanha[];
    /** Campanha que roda na cidade e o parceiro não tem item nenhum nela. */
    semItem: AcaoCampanha[];
    /** Campanhas vigentes rodando na cidade do parceiro. */
    campanhasCidade: number;
    /** false = não sabemos a localidade. Aí "0 campanhas" é "não sei", não "não tem". */
    cidadeConhecida: boolean;
}

export interface CrmPartner {
    partnerId: string;
    cidade: string;
    estabId: string;
    estabelecimento: string;
    statusParceiro: string;
    /** GMV do mês mais recente (ex.: jun./26) em R$ */
    indiceGmv: number | null;
    indiceGmvRaw: string;
    gmvMesLabel: string;
    /** Histórico de GMV mês a mês, em ordem cronológica (mais antigo → mais recente) */
    gmvMensal?: { label: string; value: number }[];
    /**
     * Status e métricas por campanha. Sempre tem entradas pros 3 tipos conhecidos
     * (ver KNOWN_CAMPAIGN_TYPE_IDS); pode ter entradas extras pra campanhas
     * descobertas dinamicamente no banco (somente-leitura).
     */
    campaigns: Record<CampaignTypeId, {
        status: PromoStatus;
        resumo: string;
        itemCount: number;
        hasActive: boolean;
        sheetInfo?: CampaignSheetInfo;
        /**
         * Fato do banco, distinto do `status` (que é marcação do CS). Diz qual é a
         * próxima ação: `sem_item`/`rascunho` = trabalho no CMS; `pendente` = a
         * oferta está pronta e falta a conversa com o parceiro. Só o CRM Jornada
         * preenche hoje.
         */
        itemState?: 'sem_item' | 'rascunho' | 'pendente' | 'aprovado';
        /** Há quantos dias a oferta pendente espera. null = sem data no banco. */
        pendenteDias?: number | null;
    }>;
    /** @deprecated use campaigns.super_promos */
    promoResumo: string;
    /** @deprecated use campaigns.cupons_destaque */
    cupomResumo: string;
    /** @deprecated use campaigns.super_promos.itemCount */
    promoItensAtivos: number;
    /** @deprecated use campaigns.cupons_destaque.itemCount */
    cupomCount: number;
    /** @deprecated use campaigns.super_promos.status */
    promoStatus: PromoStatus;
    /** @deprecated use campaigns.cupons_destaque.status */
    cupomStatus: PromoStatus;
    /** @deprecated use campaigns.super_promos.hasActive */
    hasPromoAtiva: boolean;
    /** @deprecated use campaigns.cupons_destaque.hasActive */
    hasCupomAtivo: boolean;
    campaignStatuses: CampaignStatuses;
    analista?: string;
    logoUrl?: string;
    /**
     * Parceiro que assinou e ainda não lançou. Quando presente, `diasDesdeLancamento`
     * vem undefined — o relógio dos 28 dias ainda não começou.
     */
    preLancamento?: {
        origem: 'banco' | 'trello';
        dias: number | null;
        etapa: string | null;
        diasNaEtapa: number | null;
        cardUrl?: string;
    };
    /**
     * Dia da jornada (dias desde o lançamento). Só vem preenchido no CRM Jornada,
     * que monta o CrmPartner a partir das linhas da jornada — o CRM Promoções lê do
     * INDICADOR, que não tem data de lançamento. Onde existir, a UI mostra o badge
     * de urgência do prazo de 28 dias.
     */
    diasDesdeLancamento?: number;
    /**
     * Onboarding pausado: o parceiro não está operando por problema operacional
     * (ver config/pausaOnboarding.ts). O card mostra isso no lugar do dia da
     * jornada — cobrar quem já avisou que está parado é o que a pausa evita.
     */
    pausa?: { motivo: string; previsaoRetorno: string | null };
    /**
     * Resumo das ações de marketing somando todas as campanhas — é com ele que
     * o CRM Jornada decide em qual grupo de trabalho o parceiro cai (ver
     * utils/jornadaFoco.ts). undefined = a tela não montou esse dado.
     */
    acoes?: AcoesDoParceiro;
}

export interface CrmParseInfo {
    indicadorRows: number;
    promoEspecialRows: number;
    cupomParceiroRows: number;
    parceirosRows: number;
    parceirosMatched: number;
    indicadorHeaders: string[];
    gmvColumn: string | null;
    parsedPartners: number;
    skippedRows: number;
    /** Campanhas vistas na aba PROMO-ESPECIAL que não são nenhum dos 3 tipos conhecidos — somente-leitura no CRM. */
    dynamicCampaigns: { id: string; label: string }[];
}

export type CrmViewMode = 'dashboard' | 'kanban' | 'list' | 'table' | 'calendar';

export type CrmGoalMetric = 'promo_ativa_rate' | 'promo_ativa_count' | 'pending_max' | 'offered_max';

export interface CrmGoal {
    id: string;
    scope: 'manager' | 'city';
    scopeKey: string;
    metric: CrmGoalMetric;
    target: number;
    updatedAt: string;
}

export interface CrmPipelineAggregate {
    key: string;
    label: string;
    total: number;
    aguardando: number;
    ofertei: number;
    negado: number;
    ativo: number;
    inativo: number;
    semCupom: number;
    overdueFollowUps: number;
}

export type CrmFollowUpAlertLevel = 'overdue' | 'today' | 'upcoming';

export interface CrmFollowUpAlert {
    partnerId: string;
    partner: CrmPartner;
    nextFollowUp: string;
    level: CrmFollowUpAlertLevel;
    daysOffset: number;
    notes?: string;
}
