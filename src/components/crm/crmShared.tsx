import { useState, useRef, useEffect } from 'react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale/pt-BR';
import type { PromoStatus } from '../../hooks/useStatusOverride';
import type { CampaignTypeId } from '../../config/campaignTypes';
import { formatBRL } from '../../utils/crmData';
import type { CrmPartner } from '../../types/crm';
import { DESFECHOS_LIGACAO, type DesfechoLigacao } from '../../config/desfechoLigacao';

export const STATUS_OPTIONS: { value: PromoStatus; icon: string; label: string; color: string; badge: string }[] = [
    { value: 'aguardando', icon: '🔴', label: 'Não ofertado', color: 'text-red-500', badge: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' },
    { value: 'ofertei', icon: '🟠', label: 'Aguardando retorno', color: 'text-orange-500', badge: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400' },
    { value: 'negado', icon: '⛔', label: 'Negado', color: 'text-slate-500', badge: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400' },
    { value: 'confirmado', icon: '☑️', label: 'Confirmado', color: 'text-sky-600', badge: 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400' },
    { value: 'ativo', icon: '✅', label: 'Promo ativa', color: 'text-emerald-600', badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' },
    // "Saiu do ar", não "Inativo": é o item APROVADO que o parceiro (ou o
    // suporte) desligou pelo painel. A oferta está montada, só não aparece pro
    // cliente — pede ação, por isso âmbar e não cinza de "tanto faz".
    { value: 'inativo', icon: '⚠️', label: 'Saiu do ar', color: 'text-amber-600', badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400' },
];

export function getStatusMeta(status?: PromoStatus) {
    return STATUS_OPTIONS.find(o => o.value === status) ?? STATUS_OPTIONS[0];
}

/**
 * Opções que o CS pode escolher manualmente, por campanha. 'confirmado' só existe pra
 * Cupons de destaque (fluxo de confirmação); 'ativo' nunca é escolhível ali — só o
 * sistema chega nesse estado quando o banco confirma de verdade (ver campanhasOverlay.ts).
 */
function selectableStatusOptions(campaign?: CampaignTypeId) {
    if (campaign === 'cupons_destaque') {
        return STATUS_OPTIONS.filter(o => o.value !== 'ativo' && o.value !== 'inativo');
    }
    return STATUS_OPTIONS.filter(o => o.value !== 'confirmado');
}

export function formatCrmDate(iso: string | null | undefined) {
    if (!iso) return '—';
    try {
        return format(parseISO(iso), 'dd/MM/yyyy', { locale: ptBR });
    } catch {
        return iso;
    }
}

/** Follow-up agora tem horário (ver supabase/crm_notas.sql) — formata "dd/MM/yyyy às HH:mm". */
export function formatCrmDateTime(iso: string | null | undefined) {
    if (!iso) return '—';
    try {
        return format(parseISO(iso), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR });
    } catch {
        return iso;
    }
}

/** "2026-09-10T08:00:00.000Z" -> "2026-09-10T08:00" (formato de <input type="datetime-local">). */
export function paraDatetimeLocal(iso: string): string {
    const d = parseISO(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatGmv(row: CrmPartner) {
    if (row.indiceGmv != null && row.indiceGmv > 0) return formatBRL(row.indiceGmv);
    if (row.indiceGmvRaw && row.indiceGmvRaw !== '—') return row.indiceGmvRaw;
    return '—';
}

export function PartnerAvatar({ row, size = 'md' }: { row: CrmPartner; size?: 'sm' | 'md' }) {
    const cls = size === 'sm' ? 'w-7 h-7 text-[10px]' : 'w-8 h-8 text-xs';
    if (row.logoUrl) {
        return <img src={row.logoUrl} alt="" className={`${cls} rounded-lg border border-slate-200 object-cover`} />;
    }
    return (
        <div className={`${cls} rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-bold text-slate-500 border border-slate-200 dark:border-slate-700`}>
            {(row.estabelecimento || row.cidade || '??').slice(0, 2).toUpperCase()}
        </div>
    );
}

export function StatusDropdown({
    partnerId,
    currentStatus,
    onStatusChange,
    onPartnerStatusChange,
    onCampaignStatusChange,
    campaign,
    compact = false,
}: {
    partnerId: string;
    currentStatus?: PromoStatus;
    onStatusChange?: (partnerId: string, field: 'promo_status_override' | 'cupom_status_override', newStatus: PromoStatus) => void;
    onPartnerStatusChange?: (partnerId: string, newStatus: PromoStatus) => void;
    onCampaignStatusChange?: (partnerId: string, campaign: CampaignTypeId, newStatus: PromoStatus) => void;
    campaign?: CampaignTypeId;
    compact?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const meta = getStatusMeta(currentStatus);

    useEffect(() => {
        if (!open) return;
        const close = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, [open]);

    return (
        <div ref={ref} className="relative">
            <button
                type="button"
                onClick={() => setOpen(v => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full font-bold cursor-pointer hover:opacity-80 transition-opacity ${meta.badge} ${
                    compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
                }`}
            >
                <span>{meta.icon}</span>
                {!compact && meta.label}
                <span className="material-symbols-outlined text-[14px] opacity-60">expand_more</span>
            </button>
            {open && (
                <div className="absolute z-50 left-0 mt-1 w-48 rounded-xl bg-white dark:bg-slate-800 shadow-xl ring-1 ring-black/10 dark:ring-white/10 overflow-hidden">
                    {selectableStatusOptions(campaign).map(opt => (
                        <button
                            key={opt.value}
                            onClick={() => {
                                if (onCampaignStatusChange && campaign) {
                                    onCampaignStatusChange(partnerId, campaign, opt.value);
                                } else {
                                    onStatusChange?.(partnerId, 'promo_status_override', opt.value);
                                }
                                onPartnerStatusChange?.(partnerId, opt.value);
                                setOpen(false);
                            }}
                            className={`w-full flex items-center gap-2 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-700 ${opt.color} ${currentStatus === opt.value ? 'bg-slate-50 dark:bg-slate-700/60 font-bold' : ''}`}
                        >
                            <span>{opt.icon}</span>
                            {opt.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

/**
 * Botão de ligação: abre os desfechos possíveis e grava tudo num clique —
 * contato, status, motivo e quando voltar. Antes eram três ações separadas
 * (ligar, registrar, arrastar) e por isso ninguém marcava nada.
 */
export function BotaoLigacao({ onDesfecho }: { onDesfecho: (d: DesfechoLigacao, detalhe?: string) => void }) {
    const [aberto, setAberto] = useState(false);
    const [detalhe, setDetalhe] = useState('');
    const [pedindoDetalhe, setPedindoDetalhe] = useState<DesfechoLigacao | null>(null);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!aberto) return;
        const fechar = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) {
                setAberto(false);
                setPedindoDetalhe(null);
            }
        };
        document.addEventListener('mousedown', fechar);
        return () => document.removeEventListener('mousedown', fechar);
    }, [aberto]);

    const escolher = (d: DesfechoLigacao) => {
        if (d.pedeDetalhe) { setPedindoDetalhe(d); return; }
        onDesfecho(d);
        setAberto(false);
    };

    return (
        <div ref={ref} className="relative">
            <button
                type="button"
                onClick={() => setAberto(v => !v)}
                className="p-1 rounded text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20"
                title="Registrar ligação"
            >
                <span className="material-symbols-outlined text-[16px]">call</span>
            </button>
            {aberto && (
                <div className="absolute z-50 right-0 mt-1 w-64 rounded-xl bg-white dark:bg-slate-800 shadow-xl ring-1 ring-black/10 dark:ring-white/10 overflow-hidden">
                    <p className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-700">
                        Como foi a ligação?
                    </p>
                    {pedindoDetalhe ? (
                        <div className="p-3 space-y-2">
                            <input
                                autoFocus
                                value={detalhe}
                                onChange={e => setDetalhe(e.target.value)}
                                placeholder="Qual foi o motivo?"
                                className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-700 dark:text-slate-200"
                            />
                            <div className="flex justify-end gap-2">
                                <button type="button" onClick={() => setPedindoDetalhe(null)} className="text-xs px-2 py-1 text-slate-500">Voltar</button>
                                <button
                                    type="button"
                                    onClick={() => { onDesfecho(pedindoDetalhe, detalhe.trim() || undefined); setAberto(false); setPedindoDetalhe(null); setDetalhe(''); }}
                                    className="text-xs font-bold px-3 py-1 rounded-lg bg-primary text-white"
                                >
                                    Salvar
                                </button>
                            </div>
                        </div>
                    ) : (
                        DESFECHOS_LIGACAO.map(d => (
                            <button
                                key={d.motivo}
                                type="button"
                                onClick={() => escolher(d)}
                                className="w-full flex items-start gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-left"
                            >
                                <span className="material-symbols-outlined text-[15px] text-slate-400 mt-0.5">{d.icon}</span>
                                <span className="min-w-0">
                                    {d.label}
                                    <span className="block text-[10px] text-slate-400">
                                        {d.voltarEmDias == null ? 'sai da fila' : `voltar em ${d.voltarEmDias}d`}
                                    </span>
                                </span>
                            </button>
                        ))
                    )}
                </div>
            )}
        </div>
    );
}
