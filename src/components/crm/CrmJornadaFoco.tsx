import type { CrmPartner, CrmPartnerNote } from '../../types/crm';
import type { DesfechoLigacao, MotivoLigacao } from '../../config/desfechoLigacao';
import { getDesfecho } from '../../config/desfechoLigacao';
import { BotaoLigacao, PartnerAvatar, formatCrmDate } from './crmShared';
import { agruparFoco, nomesDasCampanhas, type LinhaFoco } from '../../utils/jornadaFoco';
import { differenceInCalendarDays, isPast, isToday, parseISO } from 'date-fns';

/**
 * A lista de trabalho da jornada: quem lançou nos últimos 28 dias e NÃO tem
 * nenhuma ação de marketing no ar, separado pelo que está travando.
 *
 * Substituiu o kanban por campanha. O kanban obrigava a escolher uma campanha
 * antes de ver qualquer coisa e mostrava o mesmo parceiro em quatro telas
 * diferentes conforme a campanha escolhida — o trabalho do dia nunca cabia numa
 * tela só. O trabalho por campanha continua existindo, no CRM Promoções.
 *
 * Aqui é lista e não kanban de propósito: não há para onde arrastar. O que tira
 * um parceiro desta tela é item aprovado no banco, não uma marcação.
 */

interface Props {
    /** Já filtrados por cidade / gestor / busca pela tela de cima. */
    partners: CrmPartner[];
    getNote: (partnerId: string) => CrmPartnerNote | undefined;
    getMotivo: (row: CrmPartner, campanha: string) => MotivoLigacao | null | undefined;
    onDesfechoLigacao: (row: CrmPartner, campanha: string, desfecho: DesfechoLigacao, detalhe?: string) => void;
    onEditPartner: (partnerId: string) => void;
    /** Link do item no CMS, pela campanha que está travando. */
    getCmsUrl: (row: CrmPartner, campanhaId?: number) => string | undefined;
    /** Card do parceiro no quadro da jornada, quando existe. */
    getCardUrl: (estabId: string) => string | undefined;
}

/** Dia da jornada. Mesmas faixas das abas de período da Lista jornada 28D. */
function DiaBadge({ dias }: { dias: number }) {
    const tom = dias >= 22
        ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
        : dias >= 15
            ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
    return (
        <span className={`inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold tabular-nums ${tom}`} title="Dia da jornada de 28 dias">
            <span className="material-symbols-outlined text-[12px]">hourglass_bottom</span>
            Dia {dias}/28
        </span>
    );
}

function diasDesdeContato(iso: string | null | undefined): number | null {
    if (!iso) return null;
    try {
        return differenceInCalendarDays(new Date(), parseISO(iso));
    } catch {
        return null;
    }
}

function followUpTom(iso: string | null | undefined): string | null {
    if (!iso) return null;
    try {
        const d = parseISO(iso);
        if (isPast(d) && !isToday(d)) return 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300';
        if (isToday(d)) return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300';
        return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
    } catch {
        return null;
    }
}

function LinhaParceiro({
    linha, getNote, getMotivo, onDesfechoLigacao, onEditPartner, getCmsUrl, getCardUrl,
}: { linha: LinhaFoco } & Omit<Props, 'partners'>) {
    const { row, foco } = linha;
    const note = getNote(row.partnerId);
    // A campanha que manda é a primeira da lista: é nela que o CS clica, é dela
    // que o status é gravado. Mostrar "2 campanhas" sem eleger uma deixaria o
    // botão de ligação sem onde escrever.
    const alvo = foco.campanhas[0];
    const cmsUrl = getCmsUrl(row, alvo?.campanhaId);
    const cardUrl = getCardUrl(row.estabId);
    const desfecho = getDesfecho(getMotivo(row, alvo?.campanha ?? ''));
    const faleiHa = diasDesdeContato(note?.lastContact);
    const fbTom = followUpTom(note?.nextFollowUp);

    return (
        <div className="flex items-center gap-3 px-3 py-2.5 border-t border-slate-100 dark:border-slate-700/60 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
            <PartnerAvatar row={row} size="sm" />

            <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate leading-tight">
                    {row.estabelecimento}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {row.cidade} · {row.analista || 'Sem gestor'}
                </p>
            </div>

            <div className="hidden sm:flex flex-wrap items-center justify-end gap-1.5 max-w-[46%]">
                <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300 truncate" title={foco.campanhas.map(c => c.campanha).join(', ')}>
                    <span className="material-symbols-outlined text-[12px]">campaign</span>
                    {nomesDasCampanhas(foco.campanhas)}
                </span>
                {foco.diasEsperando != null && (
                    <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                        foco.diasEsperando >= 7
                            ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                    }`} title="Há quantos dias a oferta espera o parceiro">
                        <span className="material-symbols-outlined text-[12px]">inventory_2</span>
                        Pronta há {foco.diasEsperando}d
                    </span>
                )}
                {desfecho && desfecho.motivo !== 'sim' && (
                    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" title={desfecho.label}>
                        <span className="material-symbols-outlined text-[12px]">{desfecho.icon}</span>
                        {desfecho.chip}
                    </span>
                )}
                {faleiHa != null && (
                    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        <span className="material-symbols-outlined text-[12px]">call</span>
                        {faleiHa === 0 ? 'Falei hoje' : `Falei há ${faleiHa}d`}
                    </span>
                )}
                {note?.nextFollowUp && fbTom && (
                    <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold ${fbTom}`}>
                        <span className="material-symbols-outlined text-[12px]">event</span>
                        {formatCrmDate(note.nextFollowUp)}
                    </span>
                )}
            </div>

            {row.diasDesdeLancamento != null && <DiaBadge dias={row.diasDesdeLancamento} />}

            <div className="flex items-center gap-0.5 shrink-0">
                {cmsUrl && (
                    <a
                        href={cmsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1 rounded text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-900/20"
                        title={`Abrir ${alvo?.campanha ?? 'a campanha'} no CMS`}
                    >
                        <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                    </a>
                )}
                {cardUrl && (
                    <a
                        href={cardUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1 rounded text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-900/20"
                        title="Abrir o card no quadro da jornada"
                    >
                        <span className="material-symbols-outlined text-[16px]">sticky_note_2</span>
                    </a>
                )}
                <BotaoLigacao onDesfecho={(d, detalhe) => onDesfechoLigacao(row, alvo?.campanha ?? '', d, detalhe)} />
                <button
                    type="button"
                    onClick={() => onEditPartner(row.partnerId)}
                    className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title="Editar notas"
                >
                    <span className="material-symbols-outlined text-[16px]">edit_note</span>
                </button>
            </div>
        </div>
    );
}

export default function CrmJornadaFoco(props: Props) {
    const grupos = agruparFoco(props.partners);
    const total = grupos.reduce((n, g) => n + g.linhas.length, 0);

    if (total === 0) {
        return (
            <div className="py-16 text-center bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
                <span className="material-symbols-outlined text-4xl text-emerald-400 mb-2">task_alt</span>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Todo mundo da jornada tem ação no ar.</p>
                <p className="text-xs text-slate-400 mt-1">Com os filtros atuais não sobrou nada pra trabalhar.</p>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            {grupos.map(({ meta, linhas }) => (
                <div
                    key={meta.id}
                    className={`rounded-xl ring-1 ${meta.anel} overflow-hidden ${linhas.length === 0 ? 'opacity-60' : ''}`}
                >
                    <div className="flex items-start gap-2.5 px-3 py-2.5">
                        <span className={`material-symbols-outlined text-[20px] ${meta.cor} mt-0.5`}>{meta.icone}</span>
                        <div className="min-w-0 flex-1">
                            <p className={`text-sm font-bold ${meta.cor}`}>
                                {meta.titulo}
                                <span className="ml-2 text-xs font-bold tabular-nums opacity-70">{linhas.length}</span>
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{meta.acao}</p>
                        </div>
                    </div>
                    {linhas.length > 0 && (
                        <div className="bg-white dark:bg-slate-900">
                            {linhas.map(linha => (
                                <LinhaParceiro key={linha.row.partnerId} linha={linha} {...props} />
                            ))}
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}
