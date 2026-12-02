/**
 * Entrada isolada pra conferir a tela de Cálculo de Promoções sem login.
 *
 * A tela não puxa nada do banco — é só a calculadora —, então o preview mostra
 * exatamente o que o CS vê no painel.
 *
 * Rode `npm run dev` e abra http://localhost:5173/preview-calculo-promocoes.html
 *
 * Não entra no build de produção.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import CalculoPromocoesView from './components/CalculoPromocoesView';
import './index.css';

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <div className="min-h-screen bg-white dark:bg-slate-900">
            <CalculoPromocoesView />
        </div>
    </StrictMode>,
);
