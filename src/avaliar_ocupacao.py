import csv
import json
import math
import sys
from pathlib import Path


def instante_em_ms(valor):
    instante = float(valor)
    if not math.isfinite(instante) or instante < 0:
        raise ValueError("Use instantes em segundos, com valor maior ou igual a zero.")
    return round(instante * 1000)


def ler_rotulos(caminho):
    rotulos = {}
    with caminho.open(encoding="utf-8-sig", newline="") as arquivo:
        leitor = csv.DictReader(arquivo, strict=True)
        if leitor.fieldnames != ["instante_s", "vaga", "ocupada"]:
            raise ValueError("Use as colunas instante_s, vaga e ocupada no CSV de rótulos, nessa ordem.")
        for linha in leitor:
            vaga, estado = linha["vaga"], linha["ocupada"]
            if None in linha or not vaga or not vaga.strip() or estado not in ("0", "1"):
                raise ValueError(f"Confira a linha {leitor.line_num}. Use 0 para livre ou 1 para ocupada.")
            try:
                chave = (instante_em_ms(linha["instante_s"]), vaga)
            except (ValueError, TypeError, OverflowError) as erro:
                raise ValueError(f"O instante da linha {leitor.line_num} é inválido.") from erro
            if chave in rotulos:
                raise ValueError(f"A linha {leitor.line_num} repete a mesma vaga e instante.")
            rotulos[chave] = estado == "1"
    if not rotulos:
        raise ValueError("O CSV está sem rótulos de ocupação.")
    return rotulos


def medir(pares, posicao):
    matriz = dict.fromkeys(("vp", "fp", "fn", "vn"), 0)
    erros = []
    for instante, vaga, rotulo, estados in pares:
        previsao = estados[posicao]
        if rotulo == previsao:
            matriz["vp" if rotulo else "vn"] += 1
        else:
            matriz["fn" if rotulo else "fp"] += 1
            erros.append({"instante_s": instante / 1000, "vaga": vaga, "rotulo": int(rotulo), "previsao": int(previsao)})

    vp, fp, fn, vn = matriz["vp"], matriz["fp"], matriz["fn"], matriz["vn"]
    acertos = vp + vn
    return {
        "matriz_confusao": matriz,
        "f1": 2 * vp / (2 * vp + fp + fn) if vp + fp + fn else None,
        "recall": vp / (vp + fn) if vp + fn else None,
        "precisao": vp / (vp + fp) if vp + fp else None,
        "acuracia": acertos / len(pares) if pares else None,
        "total_acertos": acertos,
        "total_erros": len(erros),
        "erros": erros,
    }


def avaliar(dados, rotulos):
    previsoes = {}
    for amostra in dados["amostras"]:
        instante = instante_em_ms(amostra["instante_s"])
        for vaga, estado in amostra["vagas"].items():
            if (instante, vaga) in previsoes:
                raise ValueError(f"A execução repete a previsão da vaga {vaga} em {instante / 1000:g} s.")
            observado = amostra["observadas"][vaga]
            if not isinstance(observado, bool) or not isinstance(estado, bool):
                raise ValueError("A execução salva tem estados de ocupação inválidos.")
            previsoes[instante, vaga] = (observado, estado)

    pares = []
    for (instante, vaga), rotulo in sorted(rotulos.items()):
        estados = previsoes.get((instante, vaga))
        if estados is None:
            raise ValueError(f"A execução não tem previsão para a vaga {vaga} em {instante / 1000:g} s.")
        pares.append((instante, vaga, rotulo, estados))
    ocupadas = sum(rotulos.values())
    return {
        "pasta": dados["pasta"],
        "video": dados["video"],
        "pares_avaliados": len(pares),
        "instantes_avaliados": len({instante for instante, vaga in rotulos}),
        "vagas_avaliadas": len({vaga for instante, vaga in rotulos}),
        "previsoes_disponiveis": len(previsoes),
        "rotulos_por_estado": {"livres": len(rotulos) - ocupadas, "ocupadas": ocupadas},
        "sem_filtro": medir(pares, 0),
        "com_filtro": medir(pares, 1),
    }


if __name__ == "__main__":
    try:
        previsoes, rotulos, saida = map(Path, sys.argv[1:])
        dados = json.loads(previsoes.read_text(encoding="utf-8"))
        resultado = avaliar(dados, ler_rotulos(rotulos))
        saida.write_text(json.dumps(resultado, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    except (OSError, ValueError, csv.Error) as erro:
        sys.exit(f"Erro: {erro}")
    except (KeyError, TypeError, OverflowError):
        sys.exit("Erro: A execução salva não tem os estados necessários para a avaliação.")
