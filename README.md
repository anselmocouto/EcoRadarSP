# EcoRadar SP

Mapa de Ecopontos e cooperativas de reciclagem de São Paulo, com dados oficiais da Prefeitura (GeoSampa).

## Como rodar

**Backend** (FastAPI + SQLite), no terminal 1:

```bash
cd backend
pip install -r requirements.txt
python -m uvicorn main:app --reload --port 8000
```

Na primeira execução, a API baixa os dados da Prefeitura automaticamente. Para atualizar depois:

```bash
python sincronizar_prefeitura.py
```

**Frontend** (React + Vite + Leaflet), no terminal 2:

```bash
cd frontend
npm install
npm run dev
```

Abra http://localhost:5173. Para testar no celular, use o endereço "Network" que o Vite mostra (o celular precisa estar na mesma rede Wi-Fi).

## Instalar no celular (PWA)

O EcoRadar é um PWA: pode ser instalado na tela inicial e abre em tela cheia, com a animação de abertura.

- **Android (Chrome):** menu ⋮ → "Instalar app" / "Adicionar à tela inicial"
- **iPhone (Safari):** botão Compartilhar → "Adicionar à Tela de Início"

O navegador só permite instalar de verdade quando o site está em **HTTPS** (ou em `localhost`). Pela rede local (`http://192.168...`), o app abre e a animação funciona, mas o atalho abre dentro do navegador. Para instalar, publique o frontend e o backend com HTTPS (ex.: Vercel/Netlify + Render) ou use um túnel HTTPS durante os testes.

Para testar a versão de produção, com o service worker que permite abrir sem internet:

```bash
cd frontend
npm run build
npm run preview -- --host
```

Arquivos: `public/manifest.webmanifest`, `public/sw.js`, ícones em `public/icon-*.png` e a animação em `src/Splash.jsx`.

## Publicação (Render + Vercel)

- **Backend → Render:** configurado em `render.yaml`. No Render: New → Blueprint → escolha este repositório. O serviço se chama `ecoradar-sp-api` e fica em `https://ecoradar-sp-api.onrender.com`.
- **Frontend → Vercel:** no Vercel: Add New → Project → este repositório, com **Root Directory = `frontend`**. O `frontend/vercel.json` repassa `/api/*` para o Render.

Se o Render der outro endereço ao backend, atualize o `destination` em `frontend/vercel.json`.

No plano gratuito, o Render "dorme" depois de 15 minutos sem uso. A primeira abertura pode levar até 1 minuto, e o app mostra um aviso enquanto isso. O banco SQLite é recriado a cada reinício com os dados da Prefeitura (ou com a cópia em `backend/data/`).

## Fonte de dados

GeoSampa WFS: `https://wfs.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wfs`

| Camada | Conteúdo |
|---|---|
| `geoportal:ecoponto` | 128 Ecopontos: endereço, horário, materiais aceitos (inclusive gesso) |
| `geoportal:central_triagem_cooperativa` | 24 centrais de triagem e cooperativas |

Cada sincronização salva uma cópia em `backend/data/*.geojson`. Se a Prefeitura estiver fora do ar, o app usa essa cópia.

## Endpoints

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/pontos` | Todos os pontos |
| GET | `/api/pontos/proximos?lat=&lon=&raio_km=3&tipo=&material=` | Pontos no raio, do mais perto ao mais longe, com `distancia_km` |
| GET | `/api/pontos/{id}` | Um ponto |
| GET | `/api/localizar?q=01317-000` | Converte CEP ou endereço em coordenadas (ViaCEP + OpenStreetMap/Nominatim, BrasilAPI como reserva) |
| GET | `/api/status` | Totais e data da última sincronização |
| POST | `/api/sincronizar` | Baixa de novo os dados da Prefeitura |
| POST | `/api/pontos` | Cadastra um ponto manualmente |

Documentação interativa: http://localhost:8000/docs
