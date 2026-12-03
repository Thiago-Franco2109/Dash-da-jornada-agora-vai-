/**
 * Entrada isolada pra conferir o CRM Jornada 28D sem login.
 *
 * Os parceiros abaixo são os CASOS REAIS medidos na réplica em 03/12/2026 —
 * 8 esperando aceite, 6 que saíram do ar, 3 sem oferta criada — mais um com
 * ação no ar, um em pré-lançamento e um pausado, pra conferir que esses três
 * ficam fora da fila e aparecem só no rodapé "Fora da conta".
 *
 * Rode `npm run dev` e abra http://localhost:5173/preview-jornada-foco.html
 *
 * Não entra no build de produção: `vite.config.ts` não declara
 * `rollupOptions.input`, então só `index.html` é empacotado.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import CrmJornadaView from './components/CrmJornadaView';
import { CityFocusProvider } from './context/CityFocusContext';
import type { AcaoCampanha, CrmPartner } from './types/crm';
import './index.css';

type Situacao = 'aceite' | 'caiu' | 'criar' | 'no_ar';

function parceiro(
    estabId: string,
    nome: string,
    cidade: string,
    dias: number,
    situacao: Situacao,
    campanha: string,
    esperando: number | null = null,
): CrmPartner {
    const item: AcaoCampanha = { campanha, campanhaId: 26, dias: esperando };
    const vazio = { noAr: [], pendentes: [], caiu: [], rascunho: [], semItem: [] };
    const acoes = {
        ...vazio,
        ...(situacao === 'aceite' ? { pendentes: [item] }
            : situacao === 'caiu' ? { caiu: [item] }
            : situacao === 'criar' ? { semItem: [item] }
            : { noAr: [item] }),
        campanhasCidade: 5,
        cidadeConhecida: true,
    };
    return {
        partnerId: estabId,
        estabId,
        cidade,
        estabelecimento: nome,
        statusParceiro: 'ativo',
        indiceGmv: null,
        indiceGmvRaw: '—',
        gmvMesLabel: '',
        campaigns: {} as CrmPartner['campaigns'],
        acoes,
        promoResumo: '',
        cupomResumo: '',
        promoItensAtivos: 0,
        cupomCount: 0,
        promoStatus: 'aguardando',
        cupomStatus: 'aguardando',
        hasPromoAtiva: false,
        hasCupomAtivo: false,
        campaignStatuses: {},
        analista: 'THIAGO',
        diasDesdeLancamento: dias,
    };
}

const partners: CrmPartner[] = [
    // Oferta pronta, esperando o parceiro aceitar.
    parceiro('27939', 'Açaí 2 irmãos', 'Santos Dumont', 14, 'aceite', 'Tudo por R$9,99', 11),
    parceiro('20683', 'Filadélfia Sushi Bar', 'Muriaé', 7, 'aceite', 'Super Promos!', 7),
    parceiro('27235', 'Delícia Artesanal', 'São João Nepomuceno', 7, 'aceite', 'Ofertas da Casa', 7),
    parceiro('28713', 'Clarinha Picolés', 'Santos Dumont', 7, 'aceite', 'Super Promos!', 9),
    parceiro('28663', 'Pizzaria e Esfiha da Leo', 'Bicas', 6, 'aceite', 'Super Promos!', 7),
    parceiro('28725', 'Tamara Silva Bolos, doces e salgados', 'Bicas', 3, 'aceite', 'Super Promos!', 2),
    parceiro('28731', 'Dogão Mordida Certa', 'Cordeiro / Cantagalo', 1, 'aceite', 'Super Promos!', 1),
    parceiro('28737', 'Açaíteria Gelatto', 'Guaçuí', 1, 'aceite', 'Super Promos!', 1),
    // Teve item aprovado e alguém desligou.
    parceiro('28665', 'Recheia aí', 'Cordeiro / Cantagalo', 27, 'caiu', 'Super Promos!'),
    parceiro('28670', 'Supremo Hamburgueria', 'Guaçuí', 23, 'caiu', 'Super Promos!'),
    parceiro('28684', 'Delícias Express', 'Natividade', 14, 'caiu', 'Tudo por R$9,99'),
    parceiro('28706', 'Lanchonete Santa Terezinha', 'São João Nepomuceno', 14, 'caiu', 'Super Promos!'),
    parceiro('19358', 'Açaí Truck', 'Muriaé', 6, 'caiu', 'Super Promos!'),
    parceiro('28716', 'Açai M&S', 'Além Paraíba', 6, 'caiu', 'Super Promos!'),
    // Nunca teve oferta.
    parceiro('28655', 'Parada Boa', 'Piraúba', 22, 'criar', 'Super Promos!'),
    parceiro('28694', 'Sorveteria Gelatiere', 'Santos Dumont', 14, 'criar', 'Super Promos!'),
    parceiro('28704', 'JS Queijos Recheados', 'Rio Pomba', 14, 'criar', 'Super Promos!'),
    // Fora da fila: resultado, relógio parado, relógio não começado.
    parceiro('28671', 'Açaí Du Bom', 'Guaçuí', 23, 'no_ar', 'Super Promos!'),
    { ...parceiro('28681', 'Açaí Neve', 'Bom Jesus', 15, 'criar', 'Super Promos!'), pausa: { motivo: 'sem_entregador', previsaoRetorno: null } },
    { ...parceiro('28727', 'Arrumadinho na Brasa', 'Muriaé', 0, 'criar', 'Super Promos!'), diasDesdeLancamento: undefined, preLancamento: { origem: 'banco', dias: 6, etapa: 'Entrada', diasNaEtapa: 6 } },
];

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <CityFocusProvider>
            <div className="flex h-screen bg-slate-50 dark:bg-slate-950">
                <CrmJornadaView
                    partners={partners}
                    getNote={() => undefined}
                    upsertNote={() => { /* preview */ }}
                    registerContact={() => { /* preview */ }}
                />
            </div>
        </CityFocusProvider>
    </StrictMode>,
);
