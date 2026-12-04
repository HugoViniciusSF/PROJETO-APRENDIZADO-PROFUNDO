export const styles = `
  :root {
    color-scheme: dark;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    color: #edf0f2;
    background: #111316;
    --fundo: #191c21;
    --controle: #23272e;
    --hover: #2b3038;
    --campo: #14171b;
    --borda: #303640;
    --borda-forte: #4a5260;
    --secundario: #a7afb9;
    --acento: #89d8be;
    --acento-hover: #a2e5d0;
    --acento-fundo: #20372f;
    --acento-texto: #10261e;
    --perigo: #f2a9ad;
    --perigo-fundo: #412a2e;
    --mono: ui-monospace, "SF Mono", Consolas, monospace;
  }

  *, *::before, *::after { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; min-width: 0; }
  h1, h2, h3, p { margin: 0; }
  button, input, select { font: inherit; }
  button, select, input:not([type="file"], [type="radio"]) {
    min-height: 2.45rem;
    padding: .5rem .75rem;
    border: 1px solid var(--borda);
    border-radius: .4rem;
    color: inherit;
    font-size: .875rem;
    line-height: 1.3;
  }
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--controle);
    cursor: pointer;
    font-weight: 600;
  }
  button:hover:not(:disabled) {
    background: var(--hover);
    border-color: var(--borda-forte);
  }
  button:disabled, select:disabled, input:disabled { opacity: .48; cursor: default; }
  :is(a, button, input, select, video):focus-visible {
    outline: 2px solid var(--acento);
    outline-offset: 3px;
  }
  input:not([type="file"], [type="radio"]) { min-width: 0; background: var(--campo); }
  select {
    -webkit-appearance: none;
    appearance: none;
    min-width: 0;
    min-height: 2.55rem;
    padding-inline: .8rem 2.15rem;
    border-color: var(--borda-forte);
    background-color: var(--controle);
    background-image: linear-gradient(45deg, transparent 50%, var(--secundario) 50%),
      linear-gradient(135deg, var(--secundario) 50%, transparent 50%);
    background-position: right 1.08rem center, right .75rem center;
    background-size: .34rem .34rem;
    background-repeat: no-repeat;
    cursor: pointer;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  select:has(option[value=""]:checked) { color: var(--secundario); }
  select:hover:not(:disabled) { border-color: #717b88; background-color: var(--hover); }
  select:focus-visible { border-color: var(--acento); outline-offset: 2px; }
  select option, select optgroup { background: var(--fundo); color: #edf0f2; }

  @supports (appearance: base-select) and selector(select::picker(select)) {
    select, select::picker(select) { appearance: base-select; }
    select { gap: .65rem; padding-inline: .8rem; background-image: none; }
    select::picker-icon {
      content: "";
      flex: none;
      width: .48rem;
      height: .48rem;
      margin: .05rem .14rem .15rem auto;
      border: solid var(--secundario);
      border-width: 0 1.5px 1.5px 0;
      transform: rotate(45deg);
    }
    select:open { border-color: var(--acento); }
    select:open::picker-icon { transform: rotate(225deg); }
    select::picker(select) {
      inline-size: anchor-size(width);
      max-inline-size: calc(100vw - 1.5rem);
      max-block-size: min(19rem, 55vh);
      margin-block: .35rem;
      padding: .25rem;
      border: 1px solid var(--borda-forte);
      border-radius: .5rem;
      background: var(--fundo);
      box-shadow: 0 .5rem 1.25rem #0006;
    }
    select option { padding: .6rem .65rem; border-radius: .28rem; white-space: normal; }
    select option:hover, select option:focus-visible { background: var(--hover); }
    select option:checked { color: var(--acento); background: var(--acento-fundo); }
    select option[value=""]:checked { color: var(--secundario); background: var(--controle); }
    select option[value=""]::checkmark { visibility: hidden; }
  }

  @media (forced-colors: active) {
    select { appearance: auto; background-image: none; }
  }
  .primario {
    color: var(--acento-texto);
    border-color: var(--acento);
    background: var(--acento);
  }
  .primario:hover:not(:disabled) { border-color: var(--acento-hover); background: var(--acento-hover); }
  .discreto {
    border-color: transparent;
    background: transparent;
    color: var(--secundario);
  }

  .topo { background: var(--fundo); border-bottom: 1px solid var(--borda); }
  .topo-conteudo, .editor {
    width: min(100%, 96rem);
    margin-inline: auto;
    padding-inline: clamp(1rem, 3.2vw, 3rem);
  }
  .topo-conteudo {
    display: flex;
    align-items: stretch;
    justify-content: space-between;
    gap: 1.5rem;
    min-height: 3.75rem;
  }
  .marca {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: .6rem;
    color: inherit;
    font-size: .925rem;
    font-weight: 700;
    text-decoration: none;
  }
  .icone-marca {
    display: grid;
    place-items: center;
    width: 1.85rem;
    height: 1.85rem;
    border: 1px solid var(--acento);
    border-radius: .4rem;
    color: var(--acento);
    background: var(--acento-fundo);
    font-size: .95rem;
    font-weight: 770;
  }
  .abas { display: flex; flex-wrap: wrap; align-items: stretch; gap: .2rem; }
  .abas button, .link-editor {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-height: 2.6rem;
    padding: .5rem .75rem;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--secundario);
    font-size: .875rem;
    font-weight: 600;
    text-decoration: none;
  }
  .abas button:hover:not(:disabled), .link-editor:hover { background: var(--controle); color: inherit; }
  .abas button[aria-pressed="true"], .link-editor[aria-current="page"] { color: var(--acento); }
  .abas button[aria-pressed="true"]::after, .link-editor[aria-current="page"]::after {
    content: "";
    position: absolute;
    inset: auto .75rem 0;
    height: 2px;
    background: var(--acento);
  }
  .abas :focus-visible, .marca:focus-visible { outline-offset: -3px; }

  .editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(17rem, 20rem);
    align-items: start;
    gap: 1rem;
    padding-block: 2rem 2.5rem;
  }
  .cabecalho-pagina {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: .75rem 1rem;
    margin-bottom: .25rem;
  }
  h1 { font-size: clamp(1.5rem, 3vw, 1.95rem); font-weight: 700; letter-spacing: -.035em; line-height: 1.12; }
  h2 { font-size: .95rem; font-weight: 670; line-height: 1.3; }
  h3 { font-size: .875rem; font-weight: 650; }
  .acoes-topo, .acoes-vaga, .controles-deteccao {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .5rem;
  }
  .painel {
    min-width: 0;
    overflow: hidden;
    background: var(--fundo);
    border: 1px solid var(--borda);
    border-radius: .65rem;
  }
  .painel-cabecalho, .painel-rodape, .barra-painel {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .6rem;
    min-height: 3.35rem;
    padding: .7rem .95rem;
  }
  .painel-cabecalho, .barra-painel { border-bottom: 1px solid var(--borda); }
  .painel-rodape { border-top: 1px solid var(--borda); }
  .arquivo { display: grid; gap: .3rem; min-width: 0; }
  .dados-arquivo {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: .2rem .6rem;
    min-width: 0;
  }
  .dados-arquivo strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--secundario); font-size: .8rem; font-weight: 550; }
  .metadado {
    color: var(--secundario);
    font: normal .75rem / 1.4 var(--mono);
    font-variant-numeric: tabular-nums;
  }
  #tempo { flex: none; }
  .palco { display: grid; place-items: center; position: relative; background: #0b0d0f; }
  .palco :is(video, canvas, img) { display: block; width: 100%; height: auto; }
  .palco canvas { cursor: crosshair; }
  .palco .ajustando-pontos { cursor: grab; touch-action: none; }
  .palco .arrastando-ponto { cursor: grabbing; }
  .palco .sobre-video { position: absolute; inset: 0; height: 100%; pointer-events: none; }
  .vazio {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: .6rem;
    width: 100%;
    min-height: clamp(14rem, 34vw, 32rem);
    padding: 1.4rem;
    text-align: center;
    color: var(--secundario);
    font-size: .875rem;
  }
  .vazio strong { color: #e0e4e8; font-size: 1rem; font-weight: 630; }
  .vazio p { max-width: 28rem; line-height: 1.45; }
  .vazio p:empty { display: none; }
  .icone-quadro {
    width: 2.1rem;
    height: 1.55rem;
    display: grid;
    place-items: center;
    margin-bottom: .25rem;
    border: 1px solid #596371;
    border-radius: .3rem;
  }
  .icone-quadro::after {
    content: "";
    width: .85rem;
    height: .55rem;
    border-bottom: 1px solid #8a99a7;
    border-left: 1px solid #8a99a7;
    transform: skewY(-22deg);
  }

  .controles-video { flex-wrap: wrap; justify-content: space-between; }
  .controles-deteccao { margin-left: auto; justify-content: flex-end; }
  .campo-enquadramento {
    display: inline-flex;
    align-items: center;
    gap: .5rem;
    color: var(--secundario);
    font-size: .8rem;
    font-weight: 600;
  }
  .status {
    overflow-wrap: anywhere;
    color: var(--secundario);
    font-size: .8rem;
    line-height: 1.45;
  }
  .status:not(:empty) { padding: .7rem .95rem; border-top: 1px solid var(--borda); }
  .status.erro, .ajuda.erro { color: var(--perigo); }
  .resumo-ocupacao {
    position: absolute;
    inset: .65rem .65rem auto auto;
    display: flex;
    gap: .65rem;
    padding: .45rem .6rem;
    border: 1px solid #ffffff32;
    border-radius: .4rem;
    background: #14181df5;
    color: #edf0f2;
    font-size: .8rem;
    font-weight: 600;
    pointer-events: none;
  }
  .resumo-ocupacao span { display: flex; gap: .35rem; align-items: baseline; }
  .resumo-ocupacao span + span { padding-inline-start: .65rem; border-inline-start: 1px solid var(--borda-forte); }
  .resumo-ocupacao strong { font: 700 .9rem var(--mono); }
  #total-livres { color: var(--acento); }
  #total-ocupadas { color: var(--perigo); }

  .vagas .painel-cabecalho button { min-height: 2rem; }
  .form-vaga, .vagas-salvas { display: grid; gap: .65rem; padding: .95rem; }
  .form-vaga label, .opcao-salvar label:not(:has(input[type="radio"])) {
    font-size: .825rem;
    font-weight: 650;
  }
  .form-vaga input, .form-vaga select, .opcao-salvar select, .opcao-salvar input[type="text"] { width: 100%; }
  .form-vaga > .acoes-vaga:has(> [hidden]):not(:has(> :not([hidden]))) { display: none; }
  .ajuda { color: var(--secundario); font-size: .825rem; line-height: 1.5; }
  .biblioteca > .ajuda:empty, .opcao-salvar > .ajuda:empty, .corpo-modal > .ajuda:empty { display: none; }
  .vagas-salvas { padding-block: .8rem; }
  .form-vaga:not([hidden]) + .vagas-salvas { border-top: 1px solid var(--borda); }
  .vagas-salvas ul {
    list-style: none;
    padding: 0;
    margin: 0;
    max-height: clamp(11rem, 34vh, 24rem);
    overflow: auto;
    scrollbar-gutter: stable;
  }
  .vagas-salvas li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: .35rem;
    padding-block: .3rem;
  }
  .vagas-salvas li + li { border-top: 1px solid var(--borda); }
  .item-vaga {
    justify-content: flex-start;
    min-width: 0;
    min-height: 2rem;
    overflow: hidden;
    border-color: transparent;
    background: transparent;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--mono);
    font-size: .8rem;
  }
  .item-vaga[aria-pressed="true"] { color: var(--acento); background: var(--acento-fundo); }
  .vagas-salvas li span { color: var(--secundario); font-size: .75rem; white-space: nowrap; }
  .remover { min-height: 2rem; color: var(--perigo); font-size: .75rem; }

  dialog {
    width: min(30rem, calc(100vw - 2rem));
    max-height: calc(100dvh - 2rem);
    padding: 0;
    color: inherit;
    background: var(--fundo);
    border: 1px solid var(--borda-forte);
    border-radius: .65rem;
    box-shadow: 0 1rem 3rem #0007;
  }
  dialog::backdrop { background: #080a0dc9; }
  .cabecalho-modal, .corpo-modal, .acoes-modal { padding: 1rem 1.1rem; }
  .cabecalho-modal h2 { font-size: 1.1rem; }
  .cabecalho-modal p { color: var(--secundario); margin-top: .3rem; line-height: 1.45; font-size: .825rem; }
  .corpo-modal { display: grid; gap: .7rem; border-block: 1px solid var(--borda); }
  .opcao-salvar { display: grid; gap: .5rem; padding: .7rem; border: 1px solid var(--borda); border-radius: .45rem; }
  .opcao-salvar label { display: flex; align-items: center; gap: .45rem; font-size: .825rem; font-weight: 600; }
  .opcao-salvar input[type="radio"] { accent-color: var(--acento); }
  .acoes-modal { display: flex; flex-wrap: wrap; justify-content: end; gap: .5rem; }
  #form-demarcacoes .opcao-salvar { padding: 0; border: 0; }

  @media (max-width: 960px) {
    .editor { grid-template-columns: minmax(0, 1fr) minmax(15rem, 17rem); padding-block: 1.4rem 2rem; }
  }
  @media (max-width: 800px) {
    .editor { grid-template-columns: minmax(0, 1fr); }
    .topo-conteudo { flex-wrap: wrap; gap: 0; }
    .marca { min-height: 3rem; }
  }
  @media (max-width: 550px) {
    .topo-conteudo, .editor { padding-inline: .75rem; }
    .abas { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; gap: 0; }
    .abas button, .link-editor { min-width: 0; justify-content: center; padding-inline: .4rem; font-size: .75rem; text-align: center; }
    .abas button[aria-pressed="true"]::after, .link-editor[aria-current="page"]::after { inset-inline: .4rem; }
    .painel-cabecalho, .painel-rodape, .barra-painel, .form-vaga, .vagas-salvas { padding-inline: .75rem; }
    .controles-deteccao { width: 100%; justify-content: space-between; }
    .campo-enquadramento { flex-wrap: wrap; gap: .25rem; }
    .resumo-ocupacao { inset: .4rem .4rem auto auto; font-size: .75rem; }
  }
`;
