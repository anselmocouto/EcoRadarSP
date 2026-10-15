import { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, useMap } from 'react-leaflet';
import { renderToStaticMarkup } from 'react-dom/server';
import L from 'leaflet';
import Splash from './Splash.jsx';
import {
    Recycle, Handshake, BrickWall, Sofa, TreeDeciduous, PaintRoller, Smartphone, Droplet,
    Search, LocateFixed, Navigation, Clock, MapPin, List, Map as MapIcon, Sparkles, X,
    ChevronRight, ChevronDown, SlidersHorizontal, ExternalLink, Info, Lightbulb, RefreshCw,
} from 'lucide-react';

const CENTRO_SP = [-23.55052, -46.633308];

// ----------------------------------------------------------------------------
// Configuração visual
// ----------------------------------------------------------------------------
const TIPOS = {
    ecoponto: { label: 'Ecoponto', Icon: Recycle, cor: '#0284c7', classe: 'bg-sky-50 text-sky-700 ring-sky-200' },
    cooperativa: { label: 'Cooperativa', Icon: Handshake, cor: '#f97316', classe: 'bg-orange-50 text-orange-700 ring-orange-200' },
};

const MATERIAIS = {
    'Recicláveis': { Icon: Recycle, classe: 'bg-sky-50 text-sky-700' },
    'Entulho': { Icon: BrickWall, classe: 'bg-stone-100 text-stone-700' },
    'Volumosos': { Icon: Sofa, classe: 'bg-amber-50 text-amber-700' },
    'Poda': { Icon: TreeDeciduous, classe: 'bg-lime-50 text-lime-700' },
    'Gesso': { Icon: PaintRoller, classe: 'bg-violet-50 text-violet-700' },
    'Eletrônicos': { Icon: Smartphone, classe: 'bg-rose-50 text-rose-700' },
    'Óleo': { Icon: Droplet, classe: 'bg-yellow-50 text-yellow-700' },
};

// Guia rápido de descarte (regras de negócio) — base do "assistente"
const GUIA = [
    {
        termos: ['entulho', 'tijolo', 'cimento', 'azulejo', 'reforma', 'concreto', 'areia', 'telha', 'piso'],
        titulo: 'Entulho de obra', material: 'Entulho',
        texto: 'Leve a qualquer Ecoponto. O limite é de 1 m³ por dia por pessoa (cerca de 50 sacos de 20 L). Para volumes maiores, contrate uma caçamba cadastrada.',
    },
    {
        termos: ['sofá', 'sofa', 'móvel', 'movel', 'móveis', 'moveis', 'colchão', 'colchao', 'armário', 'armario', 'cama', 'guarda-roupa', 'mesa', 'cadeira'],
        titulo: 'Móveis e volumosos', material: 'Volumosos',
        texto: 'Ecopontos recebem móveis velhos, colchões e objetos grandes. Se não puder transportar, solicite a Cata-Bagulho pelo SP156.',
    },
    {
        termos: ['galho', 'poda', 'folha', 'grama', 'árvore', 'arvore', 'jardim', 'planta'],
        titulo: 'Restos de poda', material: 'Poda',
        texto: 'Galhos, folhas e restos de jardinagem vão para os Ecopontos. Amarre galhos em feixes para facilitar.',
    },
    {
        termos: ['papel', 'papelão', 'papelao', 'plástico', 'plastico', 'pet', 'garrafa', 'vidro', 'lata', 'metal', 'alumínio', 'aluminio', 'caixa', 'embalagem', 'isopor', 'reciclável', 'reciclavel'],
        titulo: 'Recicláveis secos', material: 'Recicláveis',
        texto: 'Ecopontos e cooperativas recebem papel, plástico, metal e vidro. Entregue limpos e secos — basta enxaguar as embalagens. Vidros quebrados: embrulhe em jornal.',
    },
    {
        termos: ['gesso', 'drywall', 'sanca'],
        titulo: 'Gesso', material: 'Gesso',
        texto: 'Só alguns Ecopontos recebem gesso (recebimento diferenciado). Use o filtro “Gesso” no mapa para ver quais.',
    },
    {
        termos: ['eletrônico', 'eletronico', 'celular', 'computador', 'notebook', 'tv', 'televisão', 'televisao', 'impressora', 'cabo', 'carregador', 'micro-ondas', 'eletrodoméstico', 'eletrodomestico'],
        titulo: 'Eletrônicos', material: 'Eletrônicos',
        texto: 'Há cooperativa especializada em eletrônicos, e grandes varejistas têm pontos de logística reversa (Green Eletron). Apague seus dados antes de descartar.',
    },
    {
        termos: ['óleo', 'oleo', 'fritura', 'gordura'],
        titulo: 'Óleo de cozinha', material: null,
        texto: 'Espere esfriar, coe e guarde numa garrafa PET bem fechada. Entregue em PEVs de supermercados e postos parceiros. Nunca jogue na pia: 1 litro contamina até 25 mil litros de água.',
    },
    {
        termos: ['pilha', 'bateria', 'lâmpada', 'lampada', 'fluorescente', 'led'],
        titulo: 'Pilhas, baterias e lâmpadas', material: null,
        texto: 'Não vão para Ecopontos. Entregue em supermercados, lojas de material de construção e de eletrônicos com coletor de logística reversa (Reciclus para lâmpadas, Green Eletron para pilhas). Lâmpadas fluorescentes têm mercúrio: não quebre.',
    },
    {
        termos: ['remédio', 'remedio', 'medicamento', 'seringa', 'agulha'],
        titulo: 'Medicamentos', material: null,
        texto: 'Devolva em farmácias e UBS com coletor de medicamentos. Seringas e agulhas: em garrafa PET rígida, entregue na UBS.',
    },
    {
        termos: ['pneu'],
        titulo: 'Pneus', material: null,
        texto: 'Borracharias e revendedores são obrigados a receber pneus usados (logística reversa — Reciclanip).',
    },
];

const SUGESTOES = ['sofá velho', 'óleo de cozinha', 'lâmpada fluorescente', 'entulho de reforma', 'celular'];

// ----------------------------------------------------------------------------
// Utilitários
// ----------------------------------------------------------------------------
function distanciaKm([lat1, lon1], [lat2, lon2]) {
    const rad = (x) => (x * Math.PI) / 180;
    const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
        + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(a));
}

const formatarDistancia = (km) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace('.', ',')} km`);

const normalizar = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const iconeCache = {};
function iconePino(tipo, selecionado) {
    const chave = `${tipo}-${selecionado}`;
    if (iconeCache[chave]) return iconeCache[chave];
    const { Icon, cor } = TIPOS[tipo] || TIPOS.ecoponto;
    const tam = selecionado ? 44 : 34;
    const svg = renderToStaticMarkup(<Icon size={selecionado ? 20 : 16} color="#fff" strokeWidth={2.4} />);
    iconeCache[chave] = L.divIcon({
        className: '',
        html: `<div class="pino ${selecionado ? 'pino-ativo' : ''}" style="--cor:${cor};width:${tam}px;height:${tam}px"><span>${svg}</span></div>`,
        iconSize: [tam, tam],
        iconAnchor: [tam / 2, tam],
    });
    return iconeCache[chave];
}

const iconeUsuario = L.divIcon({
    className: '',
    html: '<div class="usuario-dot"></div>',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
});

const iconeOrigem = L.divIcon({
    className: '',
    html: '<div class="origem-pin"></div>',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
});

// ----------------------------------------------------------------------------
// Componentes do mapa
// ----------------------------------------------------------------------------
function ControleMapa({ alvo, visivel }) {
    const map = useMap();
    useEffect(() => {
        if (alvo?.bounds) map.flyToBounds(alvo.bounds, { padding: [60, 60], maxZoom: 16, duration: 0.8 });
        else if (alvo) map.flyTo(alvo.coords, alvo.zoom ?? 16, { duration: 0.8 });
    }, [alvo, map]);
    useEffect(() => {
        if (visivel) setTimeout(() => map.invalidateSize(), 50);
    }, [visivel, map]);
    return null;
}

function ChipMaterial({ nome, pequeno }) {
    const m = MATERIAIS[nome];
    if (!m) return null;
    const { Icon } = m;
    return (
        <span className={`inline-flex items-center gap-1 rounded-full font-medium ${m.classe} ${pequeno ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'}`}>
            <Icon size={pequeno ? 12 : 14} /> {nome}
        </span>
    );
}

function BadgeTipo({ tipo }) {
    const t = TIPOS[tipo] || TIPOS.ecoponto;
    return (
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${t.classe}`}>
            <t.Icon size={12} /> {t.label}
        </span>
    );
}

function CardDetalhe({ ponto, onFechar }) {
    const rota = `https://www.google.com/maps/dir/?api=1&destination=${ponto.latitude},${ponto.longitude}`;
    return (
        <div className="sheet absolute inset-x-3 bottom-3 z-[500] mx-auto sm:max-w-[440px] rounded-3xl bg-white p-5 shadow-2xl shadow-slate-900/20 lg:left-4 lg:right-auto lg:bottom-4 lg:w-[400px]">
            <button onClick={onFechar} aria-label="Fechar" className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200">
                <X size={16} />
            </button>
            <div className="flex items-center gap-2 pr-10">
                <BadgeTipo tipo={ponto.tipo} />
                {ponto.distancia != null && (
                    <span className="text-xs font-medium text-slate-500">{formatarDistancia(ponto.distancia)}</span>
                )}
            </div>
            <h2 className="mt-2 text-lg font-bold leading-tight text-slate-900">{ponto.nome}</h2>
            <p className="mt-1 flex gap-1.5 text-sm text-slate-600">
                <MapPin size={16} className="mt-0.5 shrink-0 text-slate-400" />
                <span>{ponto.endereco}{ponto.bairro && !ponto.endereco.includes(ponto.bairro) ? ` · ${ponto.bairro}` : ''}</span>
            </p>
            {ponto.horario_funcionamento && (
                <p className="mt-1 flex gap-1.5 text-sm text-slate-600">
                    <Clock size={16} className="mt-0.5 shrink-0 text-slate-400" />
                    <span className="first-letter:uppercase">{ponto.horario_funcionamento}</span>
                </p>
            )}
            {ponto.materiais?.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                    {ponto.materiais.map((m) => <ChipMaterial key={m} nome={m} />)}
                </div>
            )}
            <div className="mt-4 flex gap-2">
                <a href={rota} target="_blank" rel="noreferrer"
                    className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-sky-600 py-3 text-sm font-semibold text-white shadow-lg shadow-sky-600/25 hover:bg-sky-700">
                    <Navigation size={16} /> Como chegar
                </a>
                {ponto.link && (
                    <a href={ponto.link} target="_blank" rel="noreferrer"
                        className="flex items-center justify-center gap-1.5 rounded-2xl bg-slate-100 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-200">
                        <ExternalLink size={15} /> Info
                    </a>
                )}
            </div>
        </div>
    );
}

function ItemLista({ ponto, onClick, ativo }) {
    const t = TIPOS[ponto.tipo] || TIPOS.ecoponto;
    return (
        <button onClick={onClick}
            className={`group flex w-full items-start gap-3 rounded-2xl border bg-white p-3.5 text-left transition hover:border-sky-200 hover:shadow-md active:scale-[0.99] ${ativo ? 'border-sky-300 ring-2 ring-sky-100' : 'border-slate-100 shadow-sm'}`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white" style={{ background: t.cor }}>
                <t.Icon size={20} />
            </span>
            <span className="min-w-0 flex-1">
                <span className="flex items-start justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">{ponto.nome}</span>
                    {ponto.distancia != null && (
                        <span className="shrink-0 text-xs font-semibold text-sky-700">{formatarDistancia(ponto.distancia)}</span>
                    )}
                </span>
                <span className="mt-0.5 block truncate text-xs text-slate-500">{ponto.endereco}</span>
                <span className="mt-2 flex flex-wrap gap-1">
                    {ponto.materiais.slice(0, 4).map((m) => <ChipMaterial key={m} nome={m} pequeno />)}
                </span>
            </span>
            <ChevronRight size={18} className="mt-2.5 shrink-0 text-slate-300 group-hover:text-sky-500" />
        </button>
    );
}

function Guia({ onVerPontos }) {
    const [pergunta, setPergunta] = useState('');
    const termo = normalizar(pergunta);
    const respostas = termo.length >= 3
        ? GUIA.filter((g) => g.termos.some((t) => termo.includes(normalizar(t)) || normalizar(t).includes(termo)))
        : [];

    return (
        <div className="space-y-4 pb-24 lg:pb-6">
            <div className="rounded-3xl bg-gradient-to-br from-sky-500 to-indigo-500 p-5 text-white shadow-lg shadow-sky-500/20">
                <div className="flex items-center gap-2 text-sm font-semibold text-sky-100"><Sparkles size={16} /> Assistente de descarte</div>
                <h2 className="mt-1 text-xl font-bold leading-snug">O que você quer descartar?</h2>
                <div className="relative mt-3">
                    <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input value={pergunta} onChange={(e) => setPergunta(e.target.value)}
                        placeholder="Ex.: sofá, óleo, lâmpada..."
                        className="w-full rounded-2xl bg-white py-3 pl-10 pr-4 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-white/40" />
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                    {SUGESTOES.map((s) => (
                        <button key={s} onClick={() => setPergunta(s)} className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium hover:bg-white/25">{s}</button>
                    ))}
                </div>
            </div>

            {termo.length >= 3 && respostas.length === 0 && (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-4 text-sm text-slate-500">
                    Ainda não sei sobre “{pergunta}”. Tente um termo mais geral, como “plástico” ou “móvel”.
                </div>
            )}

            {(respostas.length ? respostas : termo.length >= 3 ? [] : GUIA).map((g) => {
                const m = MATERIAIS[g.material];
                const Icon = m?.Icon ?? Lightbulb;
                return (
                    <div key={g.titulo} className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
                        <div className="flex items-center gap-3">
                            <span className={`grid h-9 w-9 place-items-center rounded-xl ${m?.classe ?? 'bg-yellow-50 text-yellow-700'}`}><Icon size={18} /></span>
                            <h3 className="font-semibold text-slate-900">{g.titulo}</h3>
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600">{g.texto}</p>
                        {g.material && (
                            <button onClick={() => onVerPontos(g.material)}
                                className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 hover:text-sky-800">
                                <MapIcon size={15} /> Ver pontos que recebem
                            </button>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

// ----------------------------------------------------------------------------
// App
// ----------------------------------------------------------------------------
export default function App() {
    const [pontos, setPontos] = useState([]);
    const [status, setStatus] = useState('carregando'); // carregando | ok | erro
    const [mostrarSplash, setMostrarSplash] = useState(true);
    const [materiaisAbertos, setMateriaisAbertos] = useState(false);
    const [demorando, setDemorando] = useState(false); // servidor gratuito "acordando"
    const [busca, setBusca] = useState('');
    const [tipo, setTipo] = useState('todos');
    const [material, setMaterial] = useState(null);
    const [aba, setAba] = useState('mapa');
    const [selecionadoId, setSelecionadoId] = useState(null);
    const [posicao, setPosicao] = useState(null);
    const [alvoMapa, setAlvoMapa] = useState(null);
    const [localizando, setLocalizando] = useState(false);
    const [origem, setOrigem] = useState(null); // { coords, rotulo } vindo de CEP/endereço digitado
    const [buscaLocal, setBuscaLocal] = useState({ estado: 'ocioso', erro: null }); // ocioso | buscando | erro

    const carregar = () => {
        setStatus('carregando');
        setDemorando(false);
        const aviso = setTimeout(() => setDemorando(true), 6000);
        fetch('/api/pontos')
            .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
            .then((data) => { setPontos(data); setStatus('ok'); })
            .catch((err) => { console.error('Erro ao carregar pontos:', err); setStatus('erro'); })
            .finally(() => { clearTimeout(aviso); setDemorando(false); });
    };

    useEffect(carregar, []);

    const localizar = () => {
        if (!navigator.geolocation) return;
        setLocalizando(true);
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => {
                const p = [coords.latitude, coords.longitude];
                setPosicao(p);
                setOrigem(null);
                setAlvoMapa({ coords: p, zoom: 14 });
                setLocalizando(false);
            },
            () => setLocalizando(false),
            { enableHighAccuracy: true, timeout: 10000 },
        );
    };

    useEffect(localizar, []);

    // CEP ou endereço -> coordenadas (a base da Prefeitura não tem CEP, então buscamos pela distância)
    const buscarLocal = (texto) => {
        const q = texto.trim();
        if (q.length < 3) return;
        setBuscaLocal({ estado: 'buscando', erro: null });
        fetch(`/api/localizar?q=${encodeURIComponent(q)}`)
            .then(async (r) => {
                const data = await r.json();
                if (!r.ok) throw new Error(data.detail || 'Local não encontrado');
                return data;
            })
            .then((data) => {
                const coords = [data.latitude, data.longitude];
                setOrigem({ coords, rotulo: data.cep ? `${data.cep} · ${data.rotulo}` : data.rotulo });
                setBusca('');
                setSelecionadoId(null);
                // enquadra o local buscado + os 3 pontos mais próximos
                const proximos = [...pontos]
                    .sort((a, b) => distanciaKm(coords, [a.latitude, a.longitude]) - distanciaKm(coords, [b.latitude, b.longitude]))
                    .slice(0, 3)
                    .map((p) => [p.latitude, p.longitude]);
                setAlvoMapa({ coords, bounds: [coords, ...proximos] });
                setBuscaLocal({ estado: 'ocioso', erro: null });
            })
            .catch((err) => setBuscaLocal({ estado: 'erro', erro: err.message }));
    };

    const pareceCep = (t) => /^\s*\d{5}-?\d{3}\s*$/.test(t);

    // CEP completo digitado: busca automaticamente
    useEffect(() => {
        if (pareceCep(busca)) buscarLocal(busca);
        else if (buscaLocal.estado === 'erro') setBuscaLocal({ estado: 'ocioso', erro: null });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [busca]);

    const referencia = origem?.coords ?? posicao ?? CENTRO_SP;

    const visiveis = useMemo(() => {
        const termo = normalizar(busca.trim());
        return pontos
            .filter((p) => tipo === 'todos' || p.tipo === tipo)
            .filter((p) => !material || p.materiais.includes(material))
            .filter((p) => !termo || /^[\d-]+$/.test(termo) || [p.nome, p.endereco, p.bairro, p.subprefeitura, p.cep].some((v) => normalizar(v).includes(termo)))
            .map((p) => ({ ...p, distancia: distanciaKm(referencia, [p.latitude, p.longitude]) }))
            .sort((a, b) => a.distancia - b.distancia);
    }, [pontos, tipo, material, busca, referencia]);

    const selecionado = visiveis.find((p) => p.id === selecionadoId)
        ?? pontos.find((p) => p.id === selecionadoId);

    const abrirPonto = (p) => {
        setSelecionadoId(p.id);
        setAlvoMapa({ coords: [p.latitude, p.longitude], zoom: 16 });
        setAba('mapa');
    };

    const verPontosDoMaterial = (m) => {
        setMaterial(m);
        setTipo('todos');
        setBusca('');
        setAba('lista');
    };

    const contagem = {
        ecoponto: pontos.filter((p) => p.tipo === 'ecoponto').length,
        cooperativa: pontos.filter((p) => p.tipo === 'cooperativa').length,
    };

    const painel = aba === 'guia' ? 'guia' : 'lista';

    const renderFiltros = (compacto) => (
        <div className="space-y-2.5">
            <form className="relative" onSubmit={(e) => { e.preventDefault(); buscarLocal(busca); e.target.querySelector('input')?.blur(); }}>
                <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="search" inputMode="search" enterKeyHint="search" value={busca} onChange={(e) => setBusca(e.target.value)}
                    placeholder="CEP, endereço, bairro ou nome"
                    className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-10 pr-10 text-sm shadow-sm placeholder:text-slate-400 focus:border-sky-400 focus:outline-none focus:ring-4 focus:ring-sky-100" />
                {buscaLocal.estado === 'buscando' ? (
                    <RefreshCw size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin text-sky-500" />
                ) : busca && (
                    <button type="button" onClick={() => setBusca('')} aria-label="Limpar" className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"><X size={16} /></button>
                )}
            </form>
            {buscaLocal.estado === 'erro' && (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{buscaLocal.erro}</p>
            )}
            {origem && (
                <div className="flex items-center gap-2 rounded-2xl bg-sky-600 py-2 pl-3 pr-2 text-xs font-medium text-white shadow-md shadow-sky-600/25">
                    <MapPin size={15} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">Perto de <b>{origem.rotulo}</b></span>
                    <button type="button" onClick={() => setOrigem(null)} aria-label="Remover local" className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/20 hover:bg-white/30"><X size={13} /></button>
                </div>
            )}
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
                {[['todos', 'Todos', null], ['ecoponto', 'Ecopontos', Recycle], ['cooperativa', 'Cooperativas', Handshake]].map(([v, rotulo, Icon]) => (
                    <button key={v} type="button" onClick={() => setTipo(v)}
                        className={`flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-1 py-2 text-xs font-semibold transition ${tipo === v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
                        {Icon && <Icon size={14} className="shrink-0" />} <span className="truncate">{rotulo}</span>
                    </button>
                ))}
            </div>
            {compacto && (
                <button type="button" onClick={() => setMateriaisAbertos(!materiaisAbertos)}
                    className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-sm transition ${material ? 'bg-sky-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}>
                    <SlidersHorizontal size={14} />
                    {material ? `Material: ${material}` : 'Filtrar por material'}
                    <ChevronDown size={14} className={`transition ${materiaisAbertos ? 'rotate-180' : ''}`} />
                </button>
            )}
            {(!compacto || materiaisAbertos) && (
                <div className={`flex flex-wrap gap-1.5 ${compacto ? 'rounded-2xl bg-white p-2 shadow-lg ring-1 ring-slate-200' : ''}`}>
                    {Object.entries(MATERIAIS).filter(([m]) => m !== 'Óleo').map(([m, { Icon }]) => (
                        <button key={m} type="button"
                            onClick={() => { setMaterial(material === m ? null : m); if (compacto) setMateriaisAbertos(false); }}
                            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${material === m ? 'bg-sky-600 text-white shadow-md shadow-sky-600/25' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
                            <Icon size={14} /> {m}
                            {material === m && <X size={12} className="-mr-0.5" />}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );

    return (
        <div className="flex h-dvh w-full flex-col overflow-hidden bg-slate-50 text-slate-800">
            {mostrarSplash && <Splash pronto={status !== 'carregando'} onFim={() => setMostrarSplash(false)} />}
            {/* Cabeçalho */}
            <header className="z-20 flex items-center justify-between border-b border-slate-100 bg-white/90 px-4 py-3 backdrop-blur">
                <div className="flex items-center gap-2.5">
                    <span className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-sky-400 to-indigo-500 text-white shadow-md shadow-sky-500/30">
                        <Recycle size={22} strokeWidth={2.4} />
                    </span>
                    <div>
                        <h1 className="text-[17px] font-extrabold leading-tight tracking-tight text-slate-900">
                            EcoRadar<span className="text-sky-600"> SP</span>
                        </h1>
                        <p className="text-xs text-slate-500">Descarte certo, perto de você</p>
                    </div>
                </div>
                <div className="hidden items-center gap-2 text-xs sm:flex">
                    <span className="rounded-full bg-sky-50 px-2.5 py-1 font-semibold text-sky-700">{contagem.ecoponto} Ecopontos</span>
                    <span className="rounded-full bg-orange-50 px-2.5 py-1 font-semibold text-orange-700">{contagem.cooperativa} Cooperativas</span>
                </div>
            </header>

            <div className="relative flex min-h-0 flex-1">
                {/* Painel lateral (desktop) / abas Lista e Guia (celular) */}
                <aside className={`${aba === 'mapa' ? 'hidden lg:flex' : 'flex'} w-full flex-col border-r border-slate-100 bg-slate-50 lg:w-[400px] lg:shrink-0`}>
                    <div className="hidden gap-1 p-3 pb-0 lg:flex">
                        {[['lista', 'Pontos de coleta', List], ['guia', 'Guia de descarte', Sparkles]].map(([v, rotulo, Icon]) => (
                            <button key={v} onClick={() => setAba(v)}
                                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-semibold transition ${painel === v ? 'bg-white text-sky-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                                <Icon size={16} /> {rotulo}
                            </button>
                        ))}
                    </div>
                    <div className="flex-1 overflow-y-auto p-4">
                        {painel === 'guia' ? (
                            <Guia onVerPontos={verPontosDoMaterial} />
                        ) : (
                            <>
                                {renderFiltros(false)}
                                <div className="mb-2 mt-4 flex items-center justify-between text-xs text-slate-500">
                                    <span>
                                        <b className="text-slate-800">{visiveis.length}</b> pontos · mais próximos {origem ? 'do local buscado' : posicao ? 'de você' : 'do centro'}
                                    </span>
                                    {!posicao && (
                                        <button onClick={localizar} className="flex items-center gap-1 font-semibold text-sky-700"><LocateFixed size={13} /> Perto de mim</button>
                                    )}
                                </div>
                                {status === 'carregando' && demorando && (
                                    <p className="mb-3 flex items-center gap-2 rounded-2xl bg-sky-50 px-3 py-2.5 text-xs font-medium text-sky-800">
                                        <RefreshCw size={14} className="shrink-0 animate-spin" />
                                        Ligando o servidor… na primeira visita do dia pode levar até 1 minuto.
                                    </p>
                                )}
                                {status === 'carregando' && (
                                    <div className="space-y-2.5">
                                        {[0, 1, 2, 3].map((i) => <div key={i} className="h-[88px] animate-pulse rounded-2xl bg-white" />)}
                                    </div>
                                )}
                                {status === 'erro' && (
                                    <div className="rounded-2xl bg-white p-5 text-center text-sm text-slate-500 shadow-sm">
                                        <Info className="mx-auto mb-2 text-rose-400" />
                                        Não foi possível carregar os pontos de coleta. Verifique sua conexão.
                                        <button onClick={carregar} className="mx-auto mt-3 flex items-center gap-1.5 font-semibold text-sky-700"><RefreshCw size={14} /> Tentar de novo</button>
                                    </div>
                                )}
                                {status === 'ok' && visiveis.length === 0 && (
                                    <div className="py-10 text-center text-sm text-slate-400">
                                        <p>Nenhum ponto com esse nome.</p>
                                        {busca.trim().length >= 3 && (
                                            <button onClick={() => buscarLocal(busca)}
                                                className="mx-auto mt-3 flex items-center gap-1.5 rounded-full bg-sky-50 px-4 py-2 font-semibold text-sky-700 hover:bg-sky-100">
                                                <MapPin size={15} /> Buscar pontos perto de “{busca.trim()}”
                                            </button>
                                        )}
                                    </div>
                                )}
                                <div className="grid gap-2.5 pb-24 sm:grid-cols-2 lg:grid-cols-1 lg:pb-4">
                                    {visiveis.slice(0, 80).map((p) => (
                                        <ItemLista key={p.id} ponto={p} ativo={p.id === selecionadoId} onClick={() => abrirPonto(p)} />
                                    ))}
                                </div>
                                <p className="pb-24 text-center text-[11px] text-slate-400 lg:pb-2">
                                    Dados oficiais: GeoSampa · Prefeitura de São Paulo
                                </p>
                            </>
                        )}
                    </div>
                </aside>

                {/* Mapa */}
                <main className={`${aba === 'mapa' ? 'block' : 'hidden lg:block'} relative flex-1`}>
                    <MapContainer center={CENTRO_SP} zoom={13} zoomControl={false} style={{ width: '100%', height: '100%' }}>
                        <TileLayer
                            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                        />
                        <ControleMapa alvo={alvoMapa} visivel={aba === 'mapa'} />
                        {posicao && <Marker position={posicao} icon={iconeUsuario} interactive={false} />}
                        {origem && <Marker position={origem.coords} icon={iconeOrigem} interactive={false} zIndexOffset={500} />}
                        {visiveis.map((p) => (
                            <Marker key={p.id} position={[p.latitude, p.longitude]}
                                icon={iconePino(p.tipo, p.id === selecionadoId)}
                                zIndexOffset={p.id === selecionadoId ? 1000 : 0}
                                eventHandlers={{ click: () => abrirPonto(p) }} />
                        ))}
                    </MapContainer>

                    {/* Filtros flutuantes no celular */}
                    <div className="pointer-events-none absolute inset-x-0 top-0 z-[400] bg-gradient-to-b from-slate-50 from-60% to-transparent p-4 pb-7 lg:hidden">
                        <div className="pointer-events-auto">{renderFiltros(true)}</div>
                    </div>

                    {status === 'carregando' && demorando && (
                        <div className="absolute inset-x-4 bottom-24 z-[450] mx-auto flex max-w-sm items-center gap-2 rounded-2xl bg-white px-4 py-3 text-xs font-medium text-slate-700 shadow-lg lg:bottom-6">
                            <RefreshCw size={15} className="shrink-0 animate-spin text-sky-600" />
                            Ligando o servidor… na primeira visita do dia pode levar até 1 minuto.
                        </div>
                    )}

                    <button onClick={localizar} aria-label="Minha localização"
                        className={`absolute right-4 z-[400] grid h-12 w-12 place-items-center rounded-2xl bg-white text-sky-600 shadow-lg shadow-slate-900/15 hover:bg-sky-50 ${selecionado ? 'bottom-[300px] lg:bottom-6' : 'bottom-24 lg:bottom-6'}`}>
                        <LocateFixed size={22} className={localizando ? 'animate-spin' : ''} />
                    </button>

                    {selecionado && <CardDetalhe ponto={selecionado} onFechar={() => setSelecionadoId(null)} />}
                </main>

                {/* Navegação inferior (celular) */}
                <nav className="absolute inset-x-3 bottom-3 z-[600] mx-auto flex rounded-3xl sm:max-w-[440px] bg-white/95 p-1.5 shadow-xl shadow-slate-900/15 ring-1 ring-slate-100 backdrop-blur lg:hidden"
                    style={{ display: aba === 'mapa' && selecionado ? 'none' : undefined }}>
                    {[['mapa', 'Mapa', MapIcon], ['lista', 'Pontos', List], ['guia', 'Guia', Sparkles]].map(([v, rotulo, Icon]) => (
                        <button key={v} onClick={() => setAba(v)}
                            className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] font-semibold transition ${aba === v ? 'bg-sky-50 text-sky-700' : 'text-slate-400'}`}>
                            <Icon size={20} strokeWidth={aba === v ? 2.4 : 2} /> {rotulo}
                        </button>
                    ))}
                </nav>
            </div>
        </div>
    );
}
