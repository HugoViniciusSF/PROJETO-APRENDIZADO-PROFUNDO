import argparse
import csv
import hashlib
import json
import math
import statistics
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import cv2
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import mlflow
import numpy as np

from alinhamento import Alinhador, ler_referencia, projetar_vagas
from avaliar_ocupacao import avaliar, ler_rotulos
from configuracao import carregar_constantes, ler_numero
from exportar_video import exportar_video
from ocupacao import analisar_amostra, carregar_detector, carregar_vagas, contornos_inteiros
from ocupacao import preparar_vagas, salvar_quadro, validar_vagas_no_quadro


raiz = Path(__file__).resolve().parents[1]
nome_experimento = "ocupacao-vagas-estacionamento"

videos_avaliacao = (
    {
        "pasta": "video_1_teste",
        "video": "video_1.mp4",
        "enquadramento": "aereo",
        "particao": "desenvolvimento_aereo",
        "referencia_s": 0,
    },
    {
        "pasta": "video_2_teste",
        "video": "video_2.mp4",
        "enquadramento": "inclinado",
        "particao": "validacao_inclinado",
        "referencia_s": 0,
    },
    {
        "pasta": "video_3_teste",
        "video": "video_3.mp4",
        "enquadramento": "aereo",
        "particao": "teste_final_aereo",
        "referencia_s": 0,
    },
)


def sha256_arquivo(caminho):
    soma = hashlib.sha256()
    with caminho.open("rb") as arquivo:
        for bloco in iter(lambda: arquivo.read(1024 * 1024), b""):
            soma.update(bloco)
    return soma.hexdigest()


def gerar_csv_ocupacao(amostras, destino):
    # mantém o mesmo formato salvo pelo editor local
    with destino.open("w", encoding="utf-8", newline="") as arquivo:
        escritor = csv.writer(arquivo)
        escritor.writerow(["instante_s", "vaga", "observado", "confirmado"])
        for amostra in amostras:
            instante = amostra["instante_s"]
            observadas = amostra["observadas"]
            for vaga, ocupado in amostra["vagas"].items():
                escritor.writerow([instante, vaga, int(observadas[vaga]), int(ocupado)])


def executar_deteccao_medida(caminho_video, vagas, enquadramento, referencia_s):
    carregar_constantes.cache_clear()
    intervalo_amostras = ler_numero(carregar_constantes(), "intervalo_amostras_s")

    inicio_carga = time.perf_counter()
    detectar, parametros = carregar_detector(enquadramento=enquadramento)
    tempo_carga_s = time.perf_counter() - inicio_carga

    captura = cv2.VideoCapture(str(caminho_video))
    try:
        fps = captura.get(cv2.CAP_PROP_FPS)
        total = captura.get(cv2.CAP_PROP_FRAME_COUNT)
        if not captura.isOpened() or not math.isfinite(fps) or fps <= 0 or not math.isfinite(total) or total < 1:
            raise ValueError("Não foi possível ler os quadros do vídeo.")

        inicio_processamento = time.perf_counter()
        alinhador = None
        if enquadramento == "aereo":
            quadro_referencia, indice_referencia = ler_referencia(captura, fps, referencia_s)
            validar_vagas_no_quadro(vagas, quadro_referencia)
            alinhador = Alinhador(quadro_referencia)

        total = int(total)
        amostras = []
        matrizes = []
        tempos_inferencia_ms = []
        primeiro_quadro = None
        estados = None
        consecutivos = dict.fromkeys(vagas, 0)
        passo = max(1, intervalo_amostras * fps)
        quantidade = math.ceil(total / passo)
        indices_amostras = (round(numero * passo) for numero in range(quantidade))
        amostrar = {indice for indice in indices_amostras if indice < total}
        limite = total if alinhador else max(amostrar) + 1

        for indice in range(limite):
            eh_amostra = indice in amostrar
            if not alinhador and not eh_amostra:
                if not captura.grab():
                    raise ValueError("Não foi possível avançar até o próximo quadro amostrado.")
                continue
            leu, quadro = captura.read()
            if not leu:
                raise ValueError("Não foi possível ler um dos quadros do vídeo.")

            vagas_no_quadro = vagas
            if alinhador:
                matriz = alinhador.matriz(quadro, indice / fps)
                matrizes.append(matriz.tolist())
                if not eh_amostra:
                    continue
                vagas_no_quadro = projetar_vagas(vagas, matriz)
            else:
                validar_vagas_no_quadro(vagas, quadro)

            # mede inferência yolo, associação por centro e filtro temporal por amostra
            t0 = time.perf_counter()
            caixas, observadas, estados = analisar_amostra(quadro, vagas_no_quadro, detectar, estados, consecutivos)
            tempos_inferencia_ms.append((time.perf_counter() - t0) * 1000.0)

            if primeiro_quadro is None:
                primeiro_quadro = (quadro.copy(), caixas, contornos_inteiros(vagas_no_quadro), estados.copy())

            amostras.append({
                "instante_s": indice / fps,
                "caixas": caixas,
                "observadas": observadas,
                "vagas": estados.copy(),
            })

        tempo_processamento_s = time.perf_counter() - inicio_processamento
        resultado = {
            "intervalo_amostras_s": intervalo_amostras,
            "parametros": parametros,
            "amostras": amostras,
        }
        if alinhador:
            parametros["alinhamento"] = alinhador.parametros
            resultado["alinhamento"] = {
                "fps": fps,
                "referencia_s": indice_referencia / fps,
                "matrizes": matrizes,
            }

        medicoes = {
            "tempo_carga_modelo_s": tempo_carga_s,
            "tempo_processamento_s": tempo_processamento_s,
            "latencia_inferencia_mediana_ms": statistics.median(tempos_inferencia_ms),
            "latencia_inferencia_media_ms": statistics.fmean(tempos_inferencia_ms),
            "latencia_total_media_ms": (tempo_processamento_s * 1000.0) / len(amostras),
            "quadros_totais": total,
            "fps": fps,
        }
        return resultado, medicoes, primeiro_quadro
    finally:
        captura.release()


def desenhar_matriz_confusao(avaliacao, titulo):
    figura, eixos = plt.subplots(1, 2, figsize=(10, 4.2), dpi=150)
    modos = (("sem_filtro", "No quadro"), ("com_filtro", "Estado confirmado"))
    for eixo, (chave, rotulo) in zip(eixos, modos):
        metricas = avaliacao[chave]
        matriz = metricas["matriz_confusao"]
        valores = np.array([[matriz["vn"], matriz["fp"]], [matriz["fn"], matriz["vp"]]], dtype=int)
        eixo.imshow(valores, cmap="Blues", vmin=0)
        eixo.set_xticks([0, 1], ["Prev. Livre", "Prev. Ocupada"])
        eixo.set_yticks([0, 1], ["Real Livre", "Real Ocupada"])
        f1 = (metricas["f1"] or 0.0) * 100.0
        rec = (metricas["recall"] or 0.0) * 100.0
        prec = (metricas["precisao"] or 0.0) * 100.0
        eixo.set_title(f"{rotulo}\nF1: {f1:.2f}% | Recall: {rec:.2f}% | Prec.: {prec:.2f}%", fontsize=10)
        limite_cor = valores.max() / 2.0 if valores.max() else 0.5
        nomes_celulas = (("VN", "FP"), ("FN", "VP"))
        for linha in range(2):
            for coluna in range(2):
                valor = valores[linha, coluna]
                cor = "white" if valor > limite_cor else "#111111"
                eixo.text(coluna, linha, f"{nomes_celulas[linha][coluna]}\n{valor}", ha="center", va="center",
                          color=cor, fontsize=11, fontweight="bold")
    figura.suptitle(titulo, fontsize=11, fontweight="bold")
    figura.tight_layout()
    return figura


def montar_texto_erros_fn(avaliacao):
    linhas = ["Vagas ocupadas exibidas como livres no estado confirmado"]
    erros_fn = [item for item in avaliacao["com_filtro"]["erros"] if item["rotulo"] == 1 and item["previsao"] == 0]
    if not erros_fn:
        linhas.append("Nenhuma vaga ocupada foi exibida como livre no recorte avaliado.")
    else:
        for item in erros_fn:
            linhas.append(f"instante={item['instante_s']:g}s | vaga={item['vaga']}")
    return "\n".join(linhas) + "\n"


def montar_relatorio_texto(caso, nome_teste, dados, avaliacao, medicoes, caminho_resultado):
    parametros = dados["parametros"]
    q = avaliacao["sem_filtro"]
    c = avaliacao["com_filtro"]
    mq = q["matriz_confusao"]
    mc = c["matriz_confusao"]
    return "\n".join([
        f"Vídeo: {caso['pasta']} ({caso['video']})",
        f"Teste: {nome_teste}",
        f"Enquadramento: {caso['enquadramento']} | Partição: {caso['particao']}",
        f"Resultado salvo: {caminho_resultado}",
        f"Pesos: {parametros['pesos']} | Entrada: {parametros['tamanho_entrada']} px | Confiança: {parametros['confianca_minima']}",
        f"Intervalo: {dados['intervalo_amostras_s']} s | Confirmação: {parametros['amostras_para_confirmar']} amostras",
        f"Pares avaliados: {avaliacao['pares_avaliados']} ({avaliacao['rotulos_por_estado']['ocupadas']} ocupadas, {avaliacao['rotulos_por_estado']['livres']} livres)",
        "",
        f"No quadro         -> F1: {q['f1']*100:.2f}% | Recall: {q['recall']*100:.2f}% | Precisão: {q['precisao']*100:.2f}% | Acurácia: {q['acuracia']*100:.2f}% | VP={mq['vp']} FP={mq['fp']} FN={mq['fn']} VN={mq['vn']}",
        f"Estado confirmado -> F1: {c['f1']*100:.2f}% | Recall: {c['recall']*100:.2f}% | Precisão: {c['precisao']*100:.2f}% | Acurácia: {c['acuracia']*100:.2f}% | VP={mc['vp']} FP={mc['fp']} FN={mc['fn']} VN={mc['vn']}",
        "",
        f"Latência inferência + associação (mediana): {medicoes['latencia_inferencia_mediana_ms']:.1f} ms/amostra",
        f"Latência inferência + associação (média):   {medicoes['latencia_inferencia_media_ms']:.1f} ms/amostra",
        f"Latência total sem carga do modelo (média): {medicoes['latencia_total_media_ms']:.1f} ms/amostra",
        f"Tempo de processamento: {medicoes['tempo_processamento_s']:.2f} s | Carga do modelo: {medicoes['tempo_carga_modelo_s']:.2f} s",
    ]) + "\n"


def configurar_mlflow():
    banco = raiz / "mlflow.db"
    artefatos = raiz / "mlruns"
    artefatos.mkdir(exist_ok=True)
    mlflow.set_tracking_uri(f"sqlite:///{banco}")
    experimento = mlflow.get_experiment_by_name(nome_experimento)
    if experimento is None:
        mlflow.create_experiment(nome_experimento, artifact_location=artefatos.as_uri())
    mlflow.set_experiment(nome_experimento)


def salvar_execucao_e_registrar(caso, nome_teste, descricao):
    diretorio_video = raiz / "data" / "videos" / caso["pasta"]
    caminho_video = diretorio_video / caso["video"]
    caminho_vagas = diretorio_video / "vagas.json"
    caminho_rotulos = diretorio_video / "rotulos_avaliacao.csv"

    demarcacao_bruta = json.loads(caminho_vagas.read_text(encoding="utf-8"))
    vagas = preparar_vagas(demarcacao_bruta)
    video_sha256 = sha256_arquivo(caminho_video)

    print(f"\n[{nome_teste}] Executando {caso['pasta']} ({caso['enquadramento']})...")
    previa, medicoes, primeiro_quadro = executar_deteccao_medida(
        caminho_video, vagas, caso["enquadramento"], caso["referencia_s"]
    )

    instante_id = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H-%M-%S")
    sufixo = uuid.uuid4().hex[:8]
    nome_pasta_res = f"deteccao-{instante_id}-{sufixo}"
    pasta_res = diretorio_video / "resultados" / nome_pasta_res
    pasta_revisao = pasta_res / "revisao"
    pasta_revisao.mkdir(parents=True, exist_ok=False)

    manifesto = {
        "pasta": caso["pasta"],
        "video": caso["video"],
        "video_sha256": video_sha256,
        "enquadramento": caso["enquadramento"],
        "demarcacao": demarcacao_bruta,
        "intervalo_amostras_s": previa["intervalo_amostras_s"],
        "parametros": previa["parametros"],
        "amostras": previa["amostras"],
    }
    if "alinhamento" in previa:
        manifesto["alinhamento"] = previa["alinhamento"]

    caminho_deteccao = pasta_res / "deteccao.json"
    caminho_csv = pasta_res / "ocupacao.csv"
    caminho_mp4 = pasta_res / "ocupacao.mp4"
    caminho_rotulos_copia = pasta_revisao / "rotulos.csv"
    caminho_avaliacao = pasta_revisao / "avaliacao.json"

    caminho_deteccao.write_text(json.dumps(manifesto, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    gerar_csv_ocupacao(previa["amostras"], caminho_csv)
    exportar_video(caminho_video, caminho_mp4, vagas, previa["amostras"], previa.get("alinhamento"))

    texto_rotulos = caminho_rotulos.read_text(encoding="utf-8")
    caminho_rotulos_copia.write_text(texto_rotulos, encoding="utf-8")
    avaliacao = avaliar(manifesto, ler_rotulos(caminho_rotulos_copia))
    avaliacao["versao_rotulos"] = hashlib.sha256(texto_rotulos.encode("utf-8")).hexdigest()
    caminho_avaliacao.write_text(json.dumps(avaliacao, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # gera imagem de amostra redimensionada para consulta rápida no mlflow
    caminho_quadro = pasta_revisao / "quadro_exemplo.jpg"
    quadro_bruto, caixas_q0, contornos_q0, estados_q0 = primeiro_quadro
    salvar_quadro(caminho_quadro, quadro_bruto, caixas_q0, contornos_q0, estados_q0)
    imagem = cv2.imread(str(caminho_quadro))
    if imagem is not None and imagem.shape[1] > 1280:
        escala = 1280 / imagem.shape[1]
        imagem = cv2.resize(imagem, (1280, round(imagem.shape[0] * escala)))
        cv2.imwrite(str(caminho_quadro), imagem, [cv2.IMWRITE_JPEG_QUALITY, 85])

    caminho_relativo = f"data/videos/{caso['pasta']}/resultados/{nome_pasta_res}"
    parametros = previa["parametros"]
    amostras = previa["amostras"]
    media_caixas = statistics.fmean(len(a["caixas"]) for a in amostras)
    media_ocupadas = statistics.fmean(sum(a["vagas"].values()) for a in amostras)

    q = avaliacao["sem_filtro"]
    c = avaliacao["com_filtro"]
    mq = q["matriz_confusao"]
    mc = c["matriz_confusao"]

    run_name = f"{caso['pasta']}__{nome_teste}"
    with mlflow.start_run(run_name=run_name):
        mlflow.set_tags({
            "descricao_teste": descricao,
            "etapas_latencia_inferencia": "inferencia yolo, associacao por centro e filtro temporal",
            "etapas_latencia_total": "leitura de quadros, alinhamento aereo quando aplicavel, inferencia yolo, associacao e filtro temporal sem carga do modelo",
            "ultralytics": parametros["ultralytics"],
            "opencv": parametros["opencv"],
            "resultado_dir": caminho_relativo,
            "video_anotado": f"{caminho_relativo}/ocupacao.mp4",
        })
        mlflow.log_params({
            "video": caso["pasta"],
            "teste": nome_teste,
            "enquadramento": caso["enquadramento"],
            "particao": caso["particao"],
            "pesos": parametros["pesos"],
            "tamanho_entrada": parametros["tamanho_entrada"],
            "confianca_minima": parametros["confianca_minima"],
            "intervalo_amostras_s": previa["intervalo_amostras_s"],
            "amostras_para_confirmar": parametros["amostras_para_confirmar"],
            "max_deteccoes": parametros["max_deteccoes"],
            "classes": ", ".join(parametros["classes"]),
            "dispositivo": parametros["dispositivo"],
            "total_vagas": len(vagas),
            "total_amostras": len(amostras),
            "pares_avaliados": avaliacao["pares_avaliados"],
            "rotulos_ocupadas": avaliacao["rotulos_por_estado"]["ocupadas"],
            "rotulos_livres": avaliacao["rotulos_por_estado"]["livres"],
        })
        mlflow.log_metrics({
            "f1_confirmado_pct": round((c["f1"] or 0.0) * 100.0, 2),
            "recall_confirmado_pct": round((c["recall"] or 0.0) * 100.0, 2),
            "precisao_confirmado_pct": round((c["precisao"] or 0.0) * 100.0, 2),
            "acuracia_confirmado_pct": round((c["acuracia"] or 0.0) * 100.0, 2),
            "vp_confirmado": mc["vp"],
            "fp_confirmado": mc["fp"],
            "fn_confirmado": mc["fn"],
            "vn_confirmado": mc["vn"],
            "acertos_confirmado": c["total_acertos"],
            "erros_confirmado": c["total_erros"],
            "f1_quadro_pct": round((q["f1"] or 0.0) * 100.0, 2),
            "recall_quadro_pct": round((q["recall"] or 0.0) * 100.0, 2),
            "precisao_quadro_pct": round((q["precisao"] or 0.0) * 100.0, 2),
            "acuracia_quadro_pct": round((q["acuracia"] or 0.0) * 100.0, 2),
            "vp_quadro": mq["vp"],
            "fp_quadro": mq["fp"],
            "fn_quadro": mq["fn"],
            "vn_quadro": mq["vn"],
            "acertos_quadro": q["total_acertos"],
            "erros_quadro": q["total_erros"],
            "media_caixas_por_amostra": round(media_caixas, 2),
            "media_ocupadas_confirmadas": round(media_ocupadas, 2),
            "latencia_inferencia_mediana_ms": round(medicoes["latencia_inferencia_mediana_ms"], 1),
            "latencia_inferencia_media_ms": round(medicoes["latencia_inferencia_media_ms"], 1),
            "latencia_total_media_ms": round(medicoes["latencia_total_media_ms"], 1),
            "tempo_processamento_s": round(medicoes["tempo_processamento_s"], 2),
            "tempo_carga_modelo_s": round(medicoes["tempo_carga_modelo_s"], 2),
        })

        titulo_fig = (
            f"{caso['pasta']} | {nome_teste} "
            f"(entrada={parametros['tamanho_entrada']}px, conf={parametros['confianca_minima']})"
        )
        figura = desenhar_matriz_confusao(avaliacao, titulo_fig)
        mlflow.log_figure(figura, "matriz_confusao.png")
        plt.close(figura)

        mlflow.log_text(montar_relatorio_texto(caso, nome_teste, manifesto, avaliacao, medicoes, caminho_relativo), "relatorio.txt")
        mlflow.log_text(montar_texto_erros_fn(avaliacao), "erros_fn_confirmado.txt")
        mlflow.log_artifact(str(caminho_avaliacao), artifact_path="avaliacao")
        mlflow.log_artifact(str(caminho_rotulos_copia), artifact_path="avaliacao")
        mlflow.log_artifact(str(caminho_csv), artifact_path="execucao")
        mlflow.log_artifact(str(caminho_deteccao), artifact_path="execucao")
        mlflow.log_artifact(str(caminho_quadro), artifact_path="visualizacao")

    print(
        f"  -> Salvo em {caminho_relativo}\n"
        f"     No quadro:         F1={q['f1']*100:.2f}% Rec={q['recall']*100:.2f}% Prec={q['precisao']*100:.2f}% Acc={q['acuracia']*100:.2f}% FN={mq['fn']} FP={mq['fp']}\n"
        f"     Estado confirmado: F1={c['f1']*100:.2f}% Rec={c['recall']*100:.2f}% Prec={c['precisao']*100:.2f}% Acc={c['acuracia']*100:.2f}% FN={mc['fn']} FP={mc['fp']}\n"
        f"     Latência: inf_mediana={medicoes['latencia_inferencia_mediana_ms']:.1f} ms | total_media={medicoes['latencia_total_media_ms']:.1f} ms"
    )


def imprimir_comparativo():
    configurar_mlflow()
    execucoes = mlflow.search_runs(experiment_names=[nome_experimento])
    if execucoes.empty:
        print("Nenhuma execução encontrada no MLflow.")
        return

    execucoes = execucoes.sort_values(by=["params.video", "params.teste"])
    colunas = [
        ("params.video", "Vídeo"),
        ("params.enquadramento", "Vista"),
        ("params.teste", "Teste"),
        ("params.tamanho_entrada", "Entrada"),
        ("params.confianca_minima", "Conf."),
        ("metrics.f1_confirmado_pct", "F1 Conf.%"),
        ("metrics.recall_confirmado_pct", "Rec Conf.%"),
        ("metrics.precisao_confirmado_pct", "Prec Conf.%"),
        ("metrics.acuracia_confirmado_pct", "Acc Conf.%"),
        ("metrics.fn_confirmado", "FN Conf."),
        ("metrics.fp_confirmado", "FP Conf."),
        ("metrics.f1_quadro_pct", "F1 Quadro%"),
        ("metrics.latencia_inferencia_mediana_ms", "Inf. Med.(ms)"),
        ("metrics.latencia_total_media_ms", "Total(ms)"),
        ("tags.video_anotado", "MP4 anotado"),
    ]
    disponiveis = [(col, rotulo) for col, rotulo in colunas if col in execucoes.columns]
    cabecalho = "| " + " | ".join(rotulo for _, rotulo in disponiveis) + " |"
    separador = "|" + "|".join("---" for _ in disponiveis) + "|"
    linhas = [cabecalho, separador]
    for _, linha in execucoes.iterrows():
        celulas = []
        for col, _ in disponiveis:
            valor = linha[col]
            if isinstance(valor, float) and valor.is_integer() and col.startswith("metrics.") and not col.endswith("_pct") and not col.endswith("_ms"):
                celulas.append(str(int(valor)))
            else:
                celulas.append(str(valor))
        linhas.append("| " + " | ".join(celulas) + " |")

    tabela = "\n".join(linhas)
    print("\n=== Comparativo MLflow ===")
    print(tabela)

    destino_csv = raiz / "mlruns" / "comparativo_mlflow.csv"
    execucoes[[col for col, _ in disponiveis]].to_csv(destino_csv, index=False)
    print(f"\nTabela CSV salva em {destino_csv.relative_to(raiz)}")


def main():
    parser = argparse.ArgumentParser(description="Roda os vídeos com constants.js atual e registra no MLflow.")
    parser.add_argument("--teste", help="rótulo desta configuração, por exemplo inicial ou refinado")
    parser.add_argument("--descricao", default="", help="resumo curto da configuração testada")
    parser.add_argument("--relatorio", action="store_true", help="exibe apenas a tabela comparativa do MLflow")
    argumentos = parser.parse_args()

    if argumentos.relatorio:
        imprimir_comparativo()
        return

    if not argumentos.teste or not argumentos.teste.strip():
        parser.error("Informe --teste para identificar a variação avaliada, ou use --relatorio.")

    configurar_mlflow()
    for caso in videos_avaliacao:
        salvar_execucao_e_registrar(caso, argumentos.teste.strip(), argumentos.descricao.strip())
    imprimir_comparativo()


if __name__ == "__main__":
    main()
