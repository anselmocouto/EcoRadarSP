"""
Sincroniza os pontos de coleta com os dados abertos da Prefeitura de São Paulo.

Fonte: GeoSampa (WFS / GeoServer da Prefeitura) — dados georreferenciados oficiais
  - geoportal:ecoponto                     -> Ecopontos (entulho, volumosos, poda, recicláveis, gesso)
  - geoportal:central_triagem_cooperativa  -> Centrais de triagem / cooperativas de reciclagem

Uso:
    python sincronizar_prefeitura.py

Se a Prefeitura estiver fora do ar, usa a última cópia salva em data/*.geojson.
"""
import json
from pathlib import Path

import requests

from main import PontoColetaModel, SessionLocal

WFS_URL = "https://wfs.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wfs"
DATA_DIR = Path(__file__).resolve().parent / "data"
FONTE = "GeoSampa - Prefeitura de São Paulo"

CAMADAS = {
    "ecoponto": "geoportal:ecoponto",
    "cooperativa": "geoportal:central_triagem_cooperativa",
}

# Palavras-chave do texto oficial -> material normalizado usado nos filtros do app
MATERIAIS_CONHECIDOS = [
    ("entulho", "Entulho"),
    ("volumos", "Volumosos"),
    ("poda", "Poda"),
    ("recicl", "Recicláveis"),
    ("gesso", "Gesso"),
    ("eletr", "Eletrônicos"),
    ("óleo", "Óleo"),
    ("oleo", "Óleo"),
    ("pilha", "Pilhas"),
    ("pneu", "Pneus"),
]


def extrair_materiais(*textos):
    texto = " ".join(t for t in textos if t).lower()
    materiais = []
    for chave, nome in MATERIAIS_CONHECIDOS:
        if chave in texto and nome not in materiais:
            materiais.append(nome)
    return materiais


def baixar_camada(nome_camada):
    params = {
        "service": "WFS",
        "version": "2.0.0",
        "request": "GetFeature",
        "typeNames": nome_camada,
        "outputFormat": "application/json",
        "srsName": "EPSG:4326",
    }
    resp = requests.get(WFS_URL, params=params, timeout=60)
    resp.raise_for_status()
    return resp.json()


def carregar_camada(tipo):
    """Baixa do GeoSampa; se falhar, usa o snapshot local."""
    arquivo = DATA_DIR / f"{tipo}.geojson"
    try:
        dados = baixar_camada(CAMADAS[tipo])
        DATA_DIR.mkdir(exist_ok=True)
        arquivo.write_text(json.dumps(dados, ensure_ascii=False), encoding="utf-8")
        return dados, "online"
    except Exception as e:
        if arquivo.exists():
            print(f"[{tipo}] GeoSampa indisponível ({e}). Usando cópia local.")
            return json.loads(arquivo.read_text(encoding="utf-8")), "cache"
        raise


def converter(tipo, feature):
    props = feature["properties"]
    lon, lat = feature["geometry"]["coordinates"][:2]

    if tipo == "ecoponto":
        return {
            "id_origem": str(props.get("cd_identificador_ecoponto")),
            "nome": f"Ecoponto {props.get('nm_ecoponto', '').strip()}",
            "endereco": (props.get("nm_endereco") or "").strip(),
            "bairro": props.get("nm_distrito"),
            "subprefeitura": props.get("nm_subprefeitura"),
            "horario_funcionamento": props.get("tx_atendimento"),
            "materiais": extrair_materiais(
                props.get("tx_recebimento_comum"), props.get("tx_recebimento_diferenciado")
            ),
            "link": "https://www.prefeitura.sp.gov.br/cidade/secretarias/subprefeituras/amlurb/ecopontos/",
            "latitude": lat,
            "longitude": lon,
        }

    # cooperativa: o endereço vem como "Rua X, 123 - Bairro"
    endereco = (props.get("nm_endereco") or "").strip()
    bairro = endereco.rsplit(" - ", 1)[1].strip() if " - " in endereco else None
    especialidade = props.get("tx_especialidade") or ""
    return {
        "id_origem": str(props.get("cd_identificador_central_triagem_cooperativa")),
        "nome": f"Cooperativa {props.get('nm_cooperativa', '').strip()}",
        "endereco": endereco,
        "bairro": bairro,
        "subprefeitura": None,
        "horario_funcionamento": "Consulte a cooperativa",
        "materiais": ["Recicláveis"] + extrair_materiais(especialidade),
        "link": props.get("tx_link_informacao"),
        "latitude": lat,
        "longitude": lon,
    }


def sincronizar(db=None):
    fechar = db is None
    db = db or SessionLocal()
    resumo = {}
    try:
        for tipo in CAMADAS:
            dados, origem = carregar_camada(tipo)
            inseridos = atualizados = 0
            for feature in dados.get("features", []):
                if not feature.get("geometry"):
                    continue
                registro = converter(tipo, feature)
                registro["materiais"] = ";".join(registro["materiais"])

                existente = (
                    db.query(PontoColetaModel)
                    .filter_by(tipo=tipo, id_origem=registro["id_origem"])
                    .first()
                )
                if existente:
                    for campo, valor in registro.items():
                        setattr(existente, campo, valor)
                    atualizados += 1
                else:
                    db.add(PontoColetaModel(tipo=tipo, fonte=FONTE, **registro))
                    inseridos += 1
            db.commit()
            resumo[tipo] = {"origem": origem, "inseridos": inseridos, "atualizados": atualizados}
            print(f"[{tipo}] {origem}: {inseridos} novos, {atualizados} atualizados")
        return resumo
    finally:
        if fechar:
            db.close()


if __name__ == "__main__":
    sincronizar()
