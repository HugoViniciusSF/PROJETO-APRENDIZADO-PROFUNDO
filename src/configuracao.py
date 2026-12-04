import json
import math
import re
from functools import cache
from pathlib import Path


@cache
def carregar_constantes():
    caminho = Path(__file__).resolve().parents[1] / "constants.js"
    try:
        texto = caminho.read_text(encoding="utf-8").strip()
        # remove comentários e preserva as sequências dentro das aspas
        texto = re.sub(r'"(?:\\.|[^"\\])*"|//[^\r\n]*',
                       lambda trecho: "" if trecho[0].startswith("//") else trecho[0], texto)
        constantes = json.loads(texto.strip().removeprefix("export default").strip().removesuffix(";"))
    except (OSError, ValueError) as erro:
        raise ValueError("Não foi possível ler constants.js. Confira as aspas duplas e as vírgulas.") from erro
    if not isinstance(constantes, dict):
        raise ValueError("Use um objeto para reunir as configurações em constants.js.")
    return constantes


def ler_grupo(configuracao, nome):
    grupo = configuracao.get(nome)
    if not isinstance(grupo, dict):
        raise ValueError(f"Confira o grupo {nome} em constants.js.")
    return grupo


def ler_numero(configuracao, nome, minimo=None, maximo=math.inf, *, inteiro=False):
    valor = configuracao.get(nome)
    tipos = (int,) if inteiro else (int, float)
    limite_inferior = math.nextafter(0, 1) if minimo is None else minimo
    if type(valor) not in tipos or not math.isfinite(valor) or not limite_inferior <= valor <= maximo:
        raise ValueError(f"Confira o valor de {nome} em constants.js.")
    return valor
