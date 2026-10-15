import { useEffect, useState } from 'react';
import { Recycle } from 'lucide-react';

const DURACAO_MIN = 2200; // ms que a animação fica na tela, no mínimo
const DURACAO_MAX = 5000; // se a API demorar, sai mesmo assim

/**
 * Tela de abertura: ondas de radar saindo do logo, o nome aparece em seguida
 * e a tela some quando os dados estão prontos (ou no tempo máximo).
 */
export default function Splash({ pronto, onFim }) {
    const [tempoMinimo, setTempoMinimo] = useState(false);
    const [saindo, setSaindo] = useState(false);

    useEffect(() => {
        const reduzir = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const t1 = setTimeout(() => setTempoMinimo(true), reduzir ? 600 : DURACAO_MIN);
        const t2 = setTimeout(() => setSaindo(true), DURACAO_MAX);
        return () => { clearTimeout(t1); clearTimeout(t2); };
    }, []);

    useEffect(() => {
        if (tempoMinimo && pronto) setSaindo(true);
    }, [tempoMinimo, pronto]);

    useEffect(() => {
        if (!saindo) return;
        const t = setTimeout(onFim, 500);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [saindo]);

    return (
        <div className={`splash ${saindo ? 'splash-saindo' : ''}`} role="status" aria-label="Carregando EcoRadar SP">
            <div className="splash-radar">
                <span className="splash-onda" />
                <span className="splash-onda" style={{ animationDelay: '0.6s' }} />
                <span className="splash-onda" style={{ animationDelay: '1.2s' }} />
                <span className="splash-varredura" />
                <span className="splash-pino" style={{ '--x': '-78px', '--y': '-40px', animationDelay: '0.5s' }} />
                <span className="splash-pino laranja" style={{ '--x': '70px', '--y': '-62px', animationDelay: '0.8s' }} />
                <span className="splash-pino" style={{ '--x': '58px', '--y': '64px', animationDelay: '1.1s' }} />
                <span className="splash-pino" style={{ '--x': '-52px', '--y': '74px', animationDelay: '1.4s' }} />
                <div className="splash-logo">
                    <Recycle size={52} strokeWidth={2.2} />
                </div>
            </div>

            <h1 className="splash-titulo">
                EcoRadar <span>SP</span>
            </h1>
            <p className="splash-sub">Descarte certo, perto de você</p>

            <div className="splash-barra"><span /></div>
            <p className="splash-fonte">Dados oficiais · Prefeitura de São Paulo</p>
        </div>
    );
}
