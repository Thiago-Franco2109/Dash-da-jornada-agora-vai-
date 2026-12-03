import { useState, useMemo } from 'react';
import type { CrmPartner, CrmPartnerNote } from '../types/crm';
import type { PromoStatus } from '../hooks/useStatusOverride';
import { campaignIdFromNome, type CampaignTypeId } from '../config/campaignTypes';
import CityFocusChip from './CityFocusChip';
import CrmJornadaFoco from './crm/CrmJornadaFoco';
import JornadaSyncPainel from './crm/JornadaSyncPainel';
import CrmFollowUpAlerts from './crm/CrmFollowUpAlerts';
import { computeFollowUpAlerts, filterCrmPartners } from '../utils/crmPipeline';
import { contarFoco } from '../utils/jornadaFoco';
import { crmCitiesMatch } from '../utils/crmData';
import { useCityIds } from '../hooks/useCityIds';
import { useCampanhaStatusCs } from '../hooks/useCampanhaStatusCs';
import { useTrelloJornada } from '../hooks/useTrelloJornada';
import { proximoFollowUp, type DesfechoLigacao } from '../config/desfechoLigacao';
import { paraDatetimeLocal } from './crm/crmShared';

/**
 * CRM Jornada 28D — a lista de trabalho de quem lançou nos últimos 28 dias e
 * ainda não tem nenhuma ação de marketing no ar.
 *
 * A tela fazia outra pergunta antes: "qual o status desta campanha?", com um
 * seletor de campanha e um kanban de 4 colunas. Isso obrigava a escolher uma
 * campanha pra ver qualquer coisa e contava o mesmo parceiro N vezes — o
 * cabeçalho anunciava "29 pra ativar" quando o trabalho real eram 17 parceiros
 * (medido em 03/12/2026). Trabalho POR CAMPANHA continua existindo, no CRM
 * Promoções; aqui a pergunta é por PARCEIRO.
 *
 * Não busca nada: recebe pronto o recorte de `enrichedData` que a tela da
 * jornada já carrega.
 */

/** Toda campanha do CMS mora na mesma rota; só muda o id. */
const CMS_CAMPANHA = 'https://admin.bigou.com.br/campanha/promocao/cadastro';

interface CrmJornadaViewProps {
    partners: CrmPartner[];
    managerFilter?: string;
    searchQuery?: string;
    cityFilter?: string;
    setCityFilter?: (city: string) => void;
    onCampaignStatusChange?: (partnerId: string, campaign: CampaignTypeId, newStatus: PromoStatus) => void;
    getNote: (partnerId: string) => CrmPartnerNote | undefined;
    upsertNote: (partnerId: string, patch: Partial<Pick<CrmPartnerNote, 'notes' | 'lastContact' | 'nextFollowUp'>>) => void;
    /** `nextFollowUp` vem do desfecho da ligação — cada motivo tem seu prazo de voltar. */
    registerContact: (partnerId: string, nextFollowUp?: string | null) => void;
}

export default function CrmJornadaView({
    partners,
    managerFilter = '',
    searchQuery = '',
    cityFilter = '',
    setCityFilter,
    onCampaignStatusChange,
    getNote,
    upsertNote,
    registerContact,
}: CrmJornadaViewProps) {
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editNotes, setEditNotes] = useState('');
    const [editFollowUp, setEditFollowUp] = useState('');
    const { getCmsPromoUrl } = useCityIds();
    const { getEntrada, setCampanhaStatus } = useCampanhaStatusCs();
    const { getCard } = useTrelloJornada();

    const visiveis = useMemo(
        () => filterCrmPartners(partners, { cityFilter, managerFilter, searchQuery, crmCitiesMatch }),
        [partners, cityFilter, managerFilter, searchQuery],
    );

    const cidades = useMemo(
        () => Array.from(new Set(partners.map(p => p.cidade).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR')),
        [partners],
    );

    const followUpAlerts = useMemo(() => computeFollowUpAlerts(visiveis, getNote), [visiveis, getNote]);
    const contagem = useMemo(() => contarFoco(visiveis), [visiveis]);

    /**
     * Um clique fecha a ligação: grava o contato, o motivo, o status da campanha
     * e quando voltar. O status é gravado NA CAMPANHA que estava travando — a
     * tela não tem mais campanha selecionada, ela vem da linha.
     */
    const registrarDesfecho = (row: CrmPartner, campanha: string, desfecho: DesfechoLigacao, detalhe?: string) => {
        registerContact(row.partnerId, proximoFollowUp(desfecho));
        if (!campanha) return;
        const id = campaignIdFromNome(campanha);
        void setCampanhaStatus(row.partnerId, id, desfecho.status, {
            motivo: desfecho.motivo,
            motivoDetalhe: detalhe ?? null,
        });
        onCampaignStatusChange?.(row.partnerId, id, desfecho.status);
    };

    const openEdit = (id: string) => {
        const note = getNote(id);
        setEditingId(id);
        setEditNotes(note?.notes ?? '');
        setEditFollowUp(note?.nextFollowUp ? paraDatetimeLocal(note.nextFollowUp) : '');
    };

    const saveEdit = () => {
        if (!editingId) return;
        upsertNote(editingId, { notes: editNotes, nextFollowUp: editFollowUp ? new Date(editFollowUp).toISOString() : null });
        setEditingId(null);
    };

    const pct = contagem.naJornada > 0 ? Math.round((contagem.comAcao / contagem.naJornada) * 100) : 0;

    return (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="max-w-[1400px] mx-auto flex flex-col gap-6">
                <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                        <h1 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
                            CRM Jornada 28D
                        </h1>
                        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                            Quem lançou nos últimos 28 dias e ainda não tem nenhuma ação de marketing no ar
                            {managerFilter ? ` · Gestor: ${managerFilter}` : ''}
                        </p>
                    </div>
                    {/* `partners`, não `visiveis`: a sincronização precisa da
                        janela inteira — ver montarPlanoSync. */}
                    <JornadaSyncPainel partners={partners} />
                </div>

                {/* O número da tela. Um só, e ele é o estoque de trabalho — não a
                    porcentagem, que sobe sozinha quando ninguém lança. */}
                <div className="flex flex-wrap items-center gap-x-8 gap-y-3 p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                    <div>
                        <p className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums leading-none">
                            {contagem.semAcao}
                        </p>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mt-1.5">
                            sem ação no ar
                        </p>
                    </div>
                    <div className="h-10 w-px bg-slate-200 dark:bg-slate-700" />
                    <div>
                        <p className="text-sm font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                            {contagem.comAcao} de {contagem.naJornada}
                            <span className="ml-2 text-emerald-600 dark:text-emerald-400">{pct}%</span>
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">já com ação no ar</p>
                    </div>
                    {contagem.urgentes > 0 && (
                        <>
                            <div className="h-10 w-px bg-slate-200 dark:bg-slate-700" />
                            <div>
                                <p className="text-sm font-bold text-red-600 dark:text-red-400 tabular-nums">
                                    {contagem.urgentes} no dia 22+
                                </p>
                                <p className="text-[11px] text-slate-400 mt-1">saem da janela esta semana</p>
                            </div>
                        </>
                    )}
                    {/* Quem está fora da conta, e por quê. Some quando é zero: o
                        rodapé existe pra explicar ausência, não pra ocupar espaço. */}
                    {(contagem.preLancamento > 0 || contagem.pausados > 0 || contagem.semCidade > 0) && (
                        <p className="text-[11px] text-slate-400 basis-full">
                            Fora da conta:
                            {contagem.preLancamento > 0 && ` ${contagem.preLancamento} em pré-lançamento (o relógio não começou)`}
                            {contagem.pausados > 0 && ` · ${contagem.pausados} com onboarding pausado`}
                            {contagem.semCidade > 0 && ` · ${contagem.semCidade} sem cidade na réplica`}
                        </p>
                    )}
                </div>

                <CrmFollowUpAlerts alerts={followUpAlerts} onPartnerClick={openEdit} />

                {setCityFilter && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                        <div className="flex items-center gap-2 shrink-0">
                            <span className="material-symbols-outlined text-primary text-[22px]">location_city</span>
                            <span className="text-sm font-bold text-slate-700 dark:text-slate-200">Cidade</span>
                        </div>
                        <select
                            value={cityFilter}
                            onChange={e => setCityFilter(e.target.value)}
                            className="flex-1 h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm px-3 text-slate-700 dark:text-slate-200 font-medium"
                        >
                            <option value="">Todas as cidades ({cidades.length})</option>
                            {cidades.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                        <CityFocusChip />
                        {cityFilter && (
                            <button type="button" onClick={() => setCityFilter('')} className="shrink-0 text-xs font-semibold text-primary hover:underline px-2">
                                Limpar filtro
                            </button>
                        )}
                    </div>
                )}

                <CrmJornadaFoco
                    partners={visiveis}
                    getNote={getNote}
                    getMotivo={(row, campanha) => (
                        campanha ? getEntrada(row.partnerId, campaignIdFromNome(campanha))?.motivo : null
                    )}
                    onDesfechoLigacao={registrarDesfecho}
                    onEditPartner={openEdit}
                    getCmsUrl={(row, campanhaId) => (
                        campanhaId == null ? undefined : getCmsPromoUrl(`${CMS_CAMPANHA}/${campanhaId}`, row.cidade, row.estabId)
                    )}
                    getCardUrl={estabId => getCard(estabId)?.url}
                />
            </div>

            {editingId && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setEditingId(null)}>
                    <div
                        className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 w-full max-w-md p-6 space-y-4"
                        onClick={e => e.stopPropagation()}
                    >
                        <h3 className="text-lg font-bold text-slate-900 dark:text-white">Notas e follow-up</h3>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Próximo follow-up</label>
                            <input
                                type="datetime-local"
                                value={editFollowUp}
                                onChange={e => setEditFollowUp(e.target.value)}
                                className="w-full h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-700 dark:text-slate-200"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Notas</label>
                            <textarea
                                value={editNotes}
                                onChange={e => setEditNotes(e.target.value)}
                                rows={4}
                                placeholder="Ex: falei com o dono, vai montar a promo no fim de semana..."
                                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 resize-none"
                            />
                        </div>
                        <p className="text-[11px] text-slate-400">
                            As notas são por parceiro e compartilhadas com o CRM Promoções.
                        </p>
                        <div className="flex justify-end gap-2 pt-2">
                            <button type="button" onClick={() => setEditingId(null)} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
                                Cancelar
                            </button>
                            <button type="button" onClick={saveEdit} className="px-4 py-2 text-sm font-bold text-white bg-primary hover:bg-primary/90 rounded-lg transition-colors">
                                Salvar
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
