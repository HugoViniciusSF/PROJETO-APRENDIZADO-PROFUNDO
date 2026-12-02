# Monitoramento de Vagas em Estacionamentos com Visão Computacional

Projeto prático da disciplina de Aprendizado Profundo (IMD / UFRN), desenvolvido por Gabriel Costa e Hugo Vinicius.

## Problema e objetivo

O projeto identifica vagas livres e ocupadas em vídeos gravados por câmeras fixas de estacionamento. O editor permite demarcar as vagas, conferir as detecções e salvar o vídeo anotado e os estados de ocupação.

## Como funciona

1. O editor usa um quadro do vídeo gravado a cada dois segundos.
2. O **YOLO26n pré-treinado** detecta automóveis e aplica o limiar de confiança configurado para a execução.
3. Uma vaga é observada como **Ocupada** quando o centro da caixa de pelo menos um automóvel cai dentro do polígono demarcado. Nos demais casos, é observada como **Livre**.
4. O filtro temporal confirma a mudança de estado após três amostras consecutivas.

As instruções para executar o editor estão em `frontend/README.md`.

## Modelos, dados e experimentos

### Dados e divisão

As gravações do estacionamento serão separadas por sessão entre validação e teste. Os rótulos de vaga livre ou ocupada serão conferidos nos quadros originais.

### Experimento

A comparação usa as previsões do YOLO26n pré-treinado nos mesmos quadros e vagas para medir o efeito do filtro temporal sobre os estados de ocupação.

### Métricas e metas

- Medir F1 e recall da classe ocupada, com matriz de confusão e contagem das vagas ocupadas exibidas como livres.
- Buscar F1 de pelo menos 92%, com alvo de 95%, e tempo de processamento de até 200 ms por quadro amostrado.
- Registrar no MLflow as partições, os parâmetros de inferência, as métricas e os arquivos das execuções.

## Tecnologias

- Python, Ultralytics e OpenCV para detecção e processamento de vídeo.
- Vite e TypeScript para o editor local.
- MLflow para registrar os experimentos de avaliação.

## Estrutura do projeto

```text
.
├── notebooks/      # preparação dos dados por sessão e avaliação com MLflow
├── src/            # inferência, classificação por vaga e exportação de vídeo
├── frontend/       # editor de vagas e reprodução das detecções
├── data/           # vídeos gravados, demarcações e resultados locais
└── README.md
```
