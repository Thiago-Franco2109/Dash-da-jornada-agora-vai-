import PromoRepasseCalculator from './PromoRepasseCalculator';

/**
 * Tela avulsa pra responder a pergunta que o parceiro sempre devolve quando o
 * CS oferece uma promoção: "e eu, quanto recebo?".
 *
 * É a mesma calculadora que fica dentro da aba Promo do parceiro — aqui só sem
 * loja escolhida, pra usar no meio da conversa no WhatsApp sem ter que achar o
 * parceiro no painel antes.
 */
export default function CalculoPromocoesView() {
    return (
        <div className="p-4 md:p-8 max-w-5xl mx-auto w-full animate-in fade-in slide-in-from-bottom-4 duration-500">
            <header className="mb-8">
                <div className="flex items-center gap-4 mb-2">
                    <div className="size-12 rounded-2xl bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                        <span className="material-symbols-outlined text-3xl">calculate</span>
                    </div>
                    <div>
                        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Cálculo de Promoções</h1>
                        <p className="text-slate-500 text-sm">
                            Quanto o parceiro recebe por pedido dentro da campanha. Preencha os quatro
                            campos e copie a resposta pronta pro WhatsApp.
                        </p>
                    </div>
                </div>
            </header>

            <PromoRepasseCalculator />

            <section className="mt-8 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-3">
                    <span className="material-symbols-outlined text-[16px] text-slate-400">function</span>
                    A conta
                </p>
                <ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
                    <li className="flex gap-3">
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 shrink-0">1.</span>
                        <p><strong>Preço final + subsídio da Bigou</strong> = base do pedido. O subsídio é
                        reembolso, não sai do bolso do cliente — mas conta como faturamento do parceiro.</p>
                    </li>
                    <li className="flex gap-3">
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 shrink-0">2.</span>
                        <p>Sobre essa base incidem a <strong>comissão</strong> e a <strong>taxa de
                        pagamento online</strong> do contrato. As duas usam a mesma base.</p>
                    </li>
                    <li className="flex gap-3">
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 shrink-0">3.</span>
                        <p>O que sobra é o <strong>líquido por pedido</strong>.</p>
                    </li>
                </ol>
                <p className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700 text-xs text-slate-400">
                    Desde 01/04/2024 o reembolso da promoção entra na base da comissão e na da taxa de
                    pagamento online — então somar o subsídio antes de descontar é exatamente o que a
                    fatura do parceiro faz. Os percentuais variam por contrato: 12% de comissão e 4% de
                    pagamento online são só os valores mais comuns, confira no CMS antes de mandar.
                </p>
            </section>
        </div>
    );
}
