import math
import re
from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import create_engine, Column, Integer, String, Float, DateTime, func
from sqlalchemy.orm import sessionmaker, Session, declarative_base
import requests

# Configuração do SQLite (arquivo ao lado deste script, independente de onde o uvicorn é iniciado)
DB_PATH = Path(__file__).resolve().parent / "ecoradar.db"
DATABASE_URL = f"sqlite:///{DB_PATH}"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class PontoColetaModel(Base):
    __tablename__ = "pontos_coleta"

    id = Column(Integer, primary_key=True, index=True)
    tipo = Column(String, nullable=False, index=True)  # "ecoponto" | "cooperativa"
    id_origem = Column(String, index=True)  # id do registro no GeoSampa
    nome = Column(String, nullable=False)
    endereco = Column(String, nullable=False)
    bairro = Column(String)  # distrito
    subprefeitura = Column(String)
    cep = Column(String)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    horario_funcionamento = Column(String)
    materiais = Column(String)  # lista separada por ";"
    link = Column(String)
    fonte = Column(String)
    atualizado_em = Column(DateTime, server_default=func.now(), onupdate=func.now())


Base.metadata.create_all(bind=engine)

app = FastAPI(title="API EcoRadar SP", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


class PontoCreate(BaseModel):
    tipo: str = "ecoponto"
    nome: str
    endereco: str
    bairro: Optional[str] = None
    subprefeitura: Optional[str] = None
    cep: Optional[str] = None
    latitude: float
    longitude: float
    horario_funcionamento: Optional[str] = None
    materiais: List[str] = []
    link: Optional[str] = None


class PontoResponse(PontoCreate):
    id: int
    fonte: Optional[str] = None
    distancia_km: Optional[float] = None


def to_response(p: PontoColetaModel, distancia: Optional[float] = None) -> PontoResponse:
    return PontoResponse(
        id=p.id,
        tipo=p.tipo,
        nome=p.nome,
        endereco=p.endereco,
        bairro=p.bairro,
        subprefeitura=p.subprefeitura,
        cep=p.cep,
        latitude=p.latitude,
        longitude=p.longitude,
        horario_funcionamento=p.horario_funcionamento,
        materiais=[m for m in (p.materiais or "").split(";") if m],
        link=p.link,
        fonte=p.fonte,
        distancia_km=round(distancia, 2) if distancia is not None else None,
    )


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


@app.on_event("startup")
def sincronizar_se_vazio():
    """Na primeira execução, importa os dados oficiais do GeoSampa automaticamente."""
    db = SessionLocal()
    try:
        if db.query(PontoColetaModel).count() == 0:
            from sincronizar_prefeitura import sincronizar
            sincronizar(db)
    except Exception as e:  # sem internet: a API sobe mesmo assim
        print(f"[startup] Não foi possível sincronizar com a Prefeitura: {e}")
    finally:
        db.close()


@app.post("/api/pontos", response_model=PontoResponse)
def criar_ponto(ponto: PontoCreate, db: Session = Depends(get_db)):
    dados = ponto.model_dump()
    dados["materiais"] = ";".join(ponto.materiais)
    db_ponto = PontoColetaModel(**dados, fonte="manual")
    db.add(db_ponto)
    db.commit()
    db.refresh(db_ponto)
    return to_response(db_ponto)


@app.get("/api/pontos", response_model=List[PontoResponse])
def listar_todos(db: Session = Depends(get_db)):
    return [to_response(p) for p in db.query(PontoColetaModel).order_by(PontoColetaModel.nome).all()]


@app.get("/api/pontos/proximos", response_model=List[PontoResponse])
def listar_proximos(
    lat: float,
    lon: float,
    raio_km: float = 5.0,
    tipo: Optional[str] = Query(None, description="ecoponto ou cooperativa"),
    material: Optional[str] = Query(None, description="ex: Entulho, Gesso, Recicláveis"),
    limite: int = 50,
    db: Session = Depends(get_db),
):
    query = db.query(PontoColetaModel)
    if tipo:
        query = query.filter(PontoColetaModel.tipo == tipo)
    if material:
        query = query.filter(PontoColetaModel.materiais.ilike(f"%{material}%"))

    # Pré-filtro por "caixa" de coordenadas (rápido no SQLite) e depois distância real
    dlat = raio_km / 111.0
    dlon = raio_km / (111.0 * max(math.cos(math.radians(lat)), 0.01))
    candidatos = query.filter(
        PontoColetaModel.latitude.between(lat - dlat, lat + dlat),
        PontoColetaModel.longitude.between(lon - dlon, lon + dlon),
    ).all()

    resultado = []
    for p in candidatos:
        d = haversine_km(lat, lon, p.latitude, p.longitude)
        if d <= raio_km:
            resultado.append((d, p))
    resultado.sort(key=lambda x: x[0])
    return [to_response(p, d) for d, p in resultado[:limite]]


@app.get("/api/pontos/{ponto_id}", response_model=PontoResponse)
def detalhe(ponto_id: int, db: Session = Depends(get_db)):
    p = db.get(PontoColetaModel, ponto_id)
    if not p:
        raise HTTPException(status_code=404, detail="Ponto não encontrado")
    return to_response(p)


@app.get("/api/status")
def status(db: Session = Depends(get_db)):
    total = db.query(PontoColetaModel).count()
    por_tipo = dict(
        db.query(PontoColetaModel.tipo, func.count()).group_by(PontoColetaModel.tipo).all()
    )
    ultima = db.query(func.max(PontoColetaModel.atualizado_em)).scalar()
    return {"total": total, "por_tipo": por_tipo, "ultima_sincronizacao": ultima}


@app.post("/api/sincronizar")
def sincronizar_agora(db: Session = Depends(get_db)):
    from sincronizar_prefeitura import sincronizar

    try:
        return sincronizar(db)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Falha ao consultar a Prefeitura: {e}")


# ----------------------------------------------------------------------------
# Geocodificação: CEP ou endereço -> coordenadas (a base da Prefeitura não tem CEP)
# ----------------------------------------------------------------------------
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
HEADERS = {"User-Agent": "EcoRadarSP/2.0 (projeto educacional)"}
_cache_localizar = {}


def _nominatim(params):
    params = {**params, "format": "json", "limit": 1, "countrycodes": "br",
              "viewbox": "-46.83,-23.36,-46.36,-24.01", "bounded": 1}
    resp = requests.get(NOMINATIM_URL, params=params, headers=HEADERS, timeout=10)
    resp.raise_for_status()
    dados = resp.json()
    if dados:
        return float(dados[0]["lat"]), float(dados[0]["lon"]), dados[0].get("display_name")
    return None


def _localizar_cep(cep):
    via = requests.get(f"https://viacep.com.br/ws/{cep}/json/", timeout=10).json()
    if via.get("erro"):
        raise HTTPException(status_code=404, detail="CEP não encontrado")
    if via.get("localidade") != "São Paulo":
        raise HTTPException(status_code=422, detail=f"CEP de {via.get('localidade')}/{via.get('uf')} — o EcoRadar cobre só a cidade de São Paulo")

    rotulo = ", ".join(x for x in [via.get("logradouro"), via.get("bairro")] if x)
    # 1) rua no OpenStreetMap (mais preciso)
    if via.get("logradouro"):
        achado = _nominatim({"street": via["logradouro"], "city": "São Paulo", "state": "SP"})
        if achado:
            return {"latitude": achado[0], "longitude": achado[1], "rotulo": rotulo, "cep": via["cep"]}
    # 2) coordenadas aproximadas da BrasilAPI
    try:
        loc = requests.get(f"https://brasilapi.com.br/api/cep/v2/{cep}", timeout=10).json()
        c = (loc.get("location") or {}).get("coordinates") or {}
        if c.get("latitude"):
            return {"latitude": float(c["latitude"]), "longitude": float(c["longitude"]), "rotulo": rotulo, "cep": via["cep"]}
    except requests.RequestException:
        pass
    # 3) bairro
    if via.get("bairro"):
        achado = _nominatim({"q": f"{via['bairro']}, São Paulo, SP"})
        if achado:
            return {"latitude": achado[0], "longitude": achado[1], "rotulo": rotulo, "cep": via["cep"]}
    raise HTTPException(status_code=404, detail="Não foi possível localizar esse CEP no mapa")


@app.get("/api/localizar")
def localizar(q: str = Query(..., min_length=3, description="CEP (01317-000) ou endereço/bairro")):
    """Converte um CEP ou endereço em coordenadas para buscar os pontos mais próximos."""
    chave = q.strip().lower()
    if chave in _cache_localizar:
        return _cache_localizar[chave]

    digitos = re.sub(r"\D", "", q)
    try:
        if len(digitos) == 8 and len(re.sub(r"[\d\s.-]", "", q)) == 0:
            resultado = _localizar_cep(digitos)
        else:
            achado = _nominatim({"q": f"{q}, São Paulo, SP"})
            if not achado:
                raise HTTPException(status_code=404, detail="Endereço não encontrado em São Paulo")
            resultado = {"latitude": achado[0], "longitude": achado[1],
                         "rotulo": ", ".join(achado[2].split(", ")[:3]), "cep": None}
    except requests.RequestException as e:
        raise HTTPException(status_code=502, detail=f"Serviço de CEP indisponível: {e}")

    _cache_localizar[chave] = resultado
    return resultado
