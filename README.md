# Monitoramento de Vagas em Estacionamentos com Visão Computacional

Projeto prático da disciplina de Aprendizado Profundo (IMD / UFRN), desenvolvido por Gabriel Costa e Hugo Vinicius.

## Problema e objetivo

O projeto identifica vagas livres e ocupadas em gravações de estacionamento nas vistas inclinada e aérea. O editor permite demarcar as vagas, conferir as detecções e salvar o vídeo anotado e os estados de ocupação.

## Como funciona

1. O editor e o comando Python analisam um quadro do vídeo gravado a cada segundo.
2. O detector usa os pesos pré-treinados do YOLO26n correspondentes ao enquadramento, com entrada de 1920 e confiança mínima de 0,25 na vista inclinada e 0,40 na vista aérea.
3. Uma vaga é observada como **Ocupada** quando o centro da caixa de pelo menos um automóvel cai dentro do polígono demarcado. Nos demais casos, é observada como **Livre**.
4. O filtro temporal confirma a mudança após três amostras consecutivas, aproximadamente dois segundos após a primeira observação do novo estado.

As instruções para executar o editor estão em `frontend/README.md`.

## Parâmetros para testes

Edite o [constants.js](constants.js) na raiz do projeto para mudar a confiança de cada vista, as classes, os pesos, o tamanho de entrada, o intervalo de amostragem ou o filtro temporal. Use ponto nos valores decimais, como `0.25`, e mantenha as aspas duplas e as vírgulas do arquivo. O editor e o comando Python usam os valores na próxima detecção. Ao abrir uma execução salva, a revisão usa os parâmetros registrados naquela execução.

## Modelos, dados e experimentos

### Pesos de detecção

Os dois arquivos `.pt` guardam pesos oficiais pré-treinados da mesma família YOLO26n, fornecidos pela Ultralytics.

- `yolo26n.pt` é usado na **Vista inclinada**, como no vídeo 2.
- `yolo26n-obb.pt` é usado na **Vista aérea**, como nos vídeos 1 e 3. Esses pesos detectam veículos pequenos e grandes com caixas orientadas. A visualização desenha o retângulo que envolve cada caixa, e a classificação por vaga usa seu centro.

No diagnóstico do vídeo 1, a detecção padrão retornou zero caixas de carro nos 910 quadros conferidos. Com o OBB, foram detectadas de 240 a 271 caixas de veículos por quadro nos 16 instantes amostrados. [Execução aérea do vídeo 1](data/videos/video_1_teste/resultados/deteccao-2026-12-04T12-57-38-5cb72d9a/deteccao.json)

### Dados e divisão

O vídeo 2 foi usado no piloto e na validação. O vídeo 1 serviu para desenvolver a detecção e o alinhamento na vista aérea. O vídeo 3 foi reservado ao teste final. A execução produz 29 amostras para 366 vagas, e a avaliação cobre 24 vagas em oito instantes. A origem da gravação ainda precisa ser registrada. [Recorte do teste](data/videos/video_3_teste/recorte_avaliacao.json)

Os arquivos JSON e CSV de `data/` e os pesos pré-treinados `data/yolo26n.pt` e `data/yolo26n-obb.pt` podem ser versionados. Os vídeos ficam na cópia local do projeto.

### Experimento

A comparação usa as previsões do YOLO26n pré-treinado nos mesmos quadros e vagas para medir o efeito do filtro temporal sobre os estados de ocupação.

Na validação do vídeo 2, foram reaproveitados 204 rótulos dos 17 instantes pares. O filtro da configuração atual também usa as observações dos instantes ímpares.

| Comparação nos 204 pares | F1 | Recall de ocupadas | Ocupadas exibidas como livres |
|---|---:|---:|---:|
| No quadro | 78,35% | 72,38% | 29 |
| Estado confirmado com amostras a cada 2 s | 76,92% | 71,43% | 30 |
| Estado confirmado com amostras a cada 1 s | 81,00% | 77,14% | 24 |

Na mesma gravação, reduzir a confiança da vista inclinada de 0,40 para 0,25 levou o F1 do estado confirmado a 90,83% e o recall a 99,05%. Os casos de vaga ocupada exibida como livre passaram de 24 para 1, e os casos de vaga livre exibida como ocupada passaram de 14 para 20. A vista inclinada usa 0,25 a partir dessa validação.

Para calcular as métricas, use o `deteccao.json` salvo pelo editor e um CSV com as colunas `instante_s`, `vaga` e `ocupada`. Use `0` para livre e `1` para ocupada. Execute na raiz do projeto, substituindo os caminhos pelos arquivos da gravação avaliada.

```bash
.venv/bin/python src/avaliar_ocupacao.py \
  caminho/da/execucao/deteccao.json \
  caminho/dos/rotulos.csv \
  caminho/da/execucao/avaliacao.json
```

O `avaliacao.json` registra as métricas, as matrizes de confusão e cada divergência entre rótulo e previsão. O script aceita um recorte de rótulos e informa sua cobertura. A avaliação pelo editor exige a revisão de todos os pares da execução.

Nos resultados novos, o `deteccao.json` guarda os pesos, as classes, os parâmetros da inferência, as versões das bibliotecas e a assinatura SHA-256 do vídeo original. A revisão pelo editor exige essa assinatura. No vídeo 2, a leitura sequencial reduziu o tempo da prévia completa de 25,4 s para 12,8 s em CPU, com as mesmas 33 amostras e previsões. Essa medição inclui a abertura do vídeo, a leitura dos quadros, a carga do modelo e a análise.

### Teste final no vídeo 3

Foram conferidos 192 pares nos quadros originais, com 168 rótulos de ocupada e 24 de livre. **No quadro** e **Estado confirmado** tiveram F1 de **42,99%** e recall de **27,38%**. Em cada saída, 122 vagas ocupadas foram exibidas como livres. O F1 ficou abaixo do mínimo de 92%. [Relatório do teste](data/videos/video_3_teste/resultados/deteccao-2026-12-04T19-02-13-2e0e58f8/revisao/avaliacao.json)

No primeiro quadro, a vaga A125 tinha um veículo estacionado sem caixa detectada. Na A259, havia uma caixa, mas seu centro caiu fora do polígono. O recorte manteve o mesmo estado real para cada vaga nos oito instantes.

Na execução medida em CPU, a inferência e a associação tiveram mediana de 126 ms por amostra. Com leitura e alinhamento dos 849 quadros, o processamento consumiu em média 1.744 ms por amostra, descontada a carga do modelo. A confirmação levou dois segundos a partir da primeira observação divergente nas mudanças confirmadas pelo sistema.

### Métricas e metas

- Medir F1 e recall da classe ocupada, com matriz de confusão e contagem das vagas ocupadas exibidas como livres.
- Buscar F1 de pelo menos 92%, com alvo de 95%, e tempo de processamento de até 200 ms por quadro amostrado.
- Registrar no MLflow as partições, os parâmetros de inferência, as métricas e os arquivos das execuções.

## Tecnologias

- Python, Ultralytics e OpenCV para detecção e processamento de vídeo.
- Vite e TypeScript para o editor local.

## Estrutura do projeto

```text
.
├── src/            # inferência, classificação por vaga e exportação de vídeo
├── frontend/       # editor de vagas e reprodução das detecções
├── data/           # vídeos gravados, demarcações e resultados de avaliação
└── README.md
```
