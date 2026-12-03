export const styles = `
  :root {
    color-scheme: light;
    font-family: Inter, "Helvetica Neue", system-ui, sans-serif;
    color: #202c29;
    background: #f3f6f4;
    --fundo: #fff;
    --borda: #dce5e0;
    --secundario: #54655f;
    --acento: #135c4c;
    --acento-foco: #0a795f;
  }

  *, *::before, *::after { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; min-width: 300px; }
  h1, h2, h3, p { margin: 0; }
  button, input, select { font: inherit; }
  button {
    min-height: 2.55rem;
    padding: .5rem .85rem;
    border: 1px solid var(--borda);
    border-radius: .5rem;
    background: var(--fundo);
    color: #253931;
    cursor: pointer;
    font-size: .875rem;
    font-weight: 600;
  }
  button:hover:not(:disabled) { background: #eef4f0; border-color: #9cb4aa; }
  button:disabled { opacity: .51; cursor: default; }
  button:focus-visible, input:focus-visible, select:focus-visible, video:focus-visible {
    outline: 2px solid var(--acento-foco);
    outline-offset: 3px;
  }
  .primario { color: #fff; border-color: var(--acento); background: var(--acento); }
  .primario:hover:not(:disabled) { background: #0d4a3c; border-color: #0d4a3c; }
  .discreto {
    border-color: transparent;
    background: transparent;
    color: var(--acento);
    padding-inline: .4rem;
  }

  .topo { background: var(--fundo); border-bottom: 1px solid var(--borda); }
  .topo-conteudo, .editor, .abas { max-width: 91rem; margin-inline: auto; padding-inline: clamp(1rem, 4vw, 3rem); }
  .topo-conteudo {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.25rem;
    padding-block: 1.15rem;
  }
  .marca { display: flex; align-items: center; gap: .8rem; }
  .icone-marca {
    display: grid;
    place-items: center;
    flex: none;
    width: 2.65rem;
    height: 2.65rem;
    color: #165748;
    background: #e5f2eb;
    border: 1px solid #d3e8de;
    border-radius: .6rem;
    font-size: 1.23rem;
    font-weight: 730;
  }
  h1 { color: #192c26; font-size: 1.35rem; letter-spacing: -.035em; }
  .marca p { margin-top: .2rem; color: var(--secundario); font-size: .875rem; }
  .acoes-topo { display: flex; flex-wrap: wrap; gap: .55rem; }
  .abas { display: flex; flex-wrap: wrap; gap: .4rem; padding-top: 1rem; }
  .abas button { border-color: transparent; background: transparent; }
  .abas button[aria-pressed="true"] { background: #e3eee8; border-color: #c9ddd1; color: var(--acento); }
  .link-editor {
    display: inline-flex;
    align-items: center;
    padding: .5rem .85rem;
    border: 1px solid var(--borda);
    border-radius: .5rem;
    color: var(--acento);
    font-size: .875rem;
    font-weight: 650;
    text-decoration: none;
  }
  .link-editor:hover { background: #e6f0eb; }
  .link-editor:focus-visible { outline: 2px solid var(--acento-foco); outline-offset: 3px; }

  .editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(16.5rem, 20rem);
    align-items: start;
    gap: 1rem;
    padding-block: 1.75rem;
  }
  .painel {
    min-width: 0;
    overflow: hidden;
    background: var(--fundo);
    border: 1px solid var(--borda);
    border-radius: .75rem;
  }
  .painel-cabecalho, .painel-rodape {
    padding: .75rem 1rem;
    min-height: 3.55rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .6rem;
  }
  h2 { font-size: 1rem; font-weight: 670; }
  .metadado { color: var(--secundario); font-size: .8rem; }
  .palco { display: grid; place-items: center; position: relative; background: #16221f; }
  .palco video, .palco canvas { display: block; width: 100%; height: auto; }
  .palco canvas { cursor: crosshair; }
  .palco .sobre-video { position: absolute; inset: 0; height: 100%; pointer-events: none; }
  .vazio {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: .7rem;
    width: 100%;
    min-height: clamp(15rem, 34vw, 29rem);
    padding: 1.2rem;
    text-align: center;
    color: #f1faf6;
    background-image: linear-gradient(#ffffff0a 1px, transparent 1px), linear-gradient(90deg, #ffffff0a 1px, transparent 1px);
    background-size: 2rem 2rem;
  }
  .vazio strong { font-size: 1.06rem; }
  .vazio p { max-width: 26rem; color: #c0d0ca; font-size: .9rem; }
  .icone-quadro {
    width: 2.45rem;
    height: 1.85rem;
    border: 2px solid #96bfad;
    border-radius: .28rem;
    display: grid;
    place-items: center;
    margin-bottom: .25rem;
  }
  .icone-quadro::after { content: ""; width: .62rem; height: .5rem; border: 1px solid #96bfad; border-radius: .1rem; }
  .painel-rodape { min-height: 4.15rem; }
  .painel-rodape button { flex-shrink: 0; }
  .arquivo { min-width: 0; display: grid; gap: .15rem; }
  .arquivo strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .875rem; }

  .vagas .painel-cabecalho { border-bottom: 1px solid var(--borda); }
  .vagas .painel-cabecalho button { min-height: 2rem; padding-block: .25rem; }
  .form-vaga, .vagas-salvas { display: grid; gap: .65rem; padding: 1rem; }
  .form-vaga label, .vagas-salvas h3 { font-size: .875rem; font-weight: 650; }
  .form-vaga input, .form-vaga select, .opcao-salvar select, .opcao-salvar input[type="text"] {
    width: 100%;
    min-height: 2.6rem;
    padding: .5rem .7rem;
    border: 1px solid #cddad3;
    border-radius: .45rem;
    color: #24372f;
    background: #fff;
  }
  .form-vaga input:disabled { color: var(--secundario); background: #f4f7f5; }
  .form-vaga select, .opcao-salvar select { padding-right: 1.55rem; }
  .biblioteca > button { justify-self: start; }
  .ajuda { color: var(--secundario); font-size: .875rem; line-height: 1.45; }
  .acoes-vaga { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; }
  .form-vaga > .primario { margin-top: .25rem; }
  .vagas-salvas { border-top: 1px solid var(--borda); }
  .vagas-salvas ul { list-style: none; padding: 0; margin: 0; }
  .vagas-salvas li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: .5rem;
    padding-top: .4rem;
  }
  .vagas-salvas li + li { margin-top: .4rem; border-top: 1px solid var(--borda); }
  .item-vaga { min-width: 0; min-height: 2.15rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
  .item-vaga[aria-pressed="true"] { color: #124436; background: #e6f3ed; border-color: #b7dacf; }
  .vagas-salvas li span { color: var(--secundario); font-size: .8rem; }
  .remover { min-height: 2.15rem; color: #93372e; }
  .status { grid-column: 1 / -1; margin-inline: .15rem; min-height: 1.5rem; color: #315d50; font-size: .875rem; }
  .status.erro { color: #93372e; }

  dialog {
    width: min(32rem, calc(100vw - 2rem));
    padding: 0;
    color: #202c29;
    background: var(--fundo);
    border: 1px solid var(--borda);
    border-radius: .75rem;
    box-shadow: 0 1rem 4rem #182e2440;
  }
  dialog::backdrop { background: #12241db3; }
  .cabecalho-modal, .corpo-modal, .acoes-modal { padding: 1rem 1.2rem; }
  .cabecalho-modal p { color: var(--secundario); margin-top: .35rem; line-height: 1.45; font-size: .9rem; }
  .corpo-modal { display: grid; gap: .75rem; border-block: 1px solid var(--borda); }
  .opcao-salvar { display: grid; gap: .5rem; padding: .7rem; border: 1px solid var(--borda); border-radius: .55rem; }
  .opcao-salvar label { display: flex; align-items: center; gap: .45rem; font-size: .875rem; font-weight: 600; }
  .opcao-salvar input[type="radio"] { accent-color: var(--acento); }
  .acoes-modal { display: flex; flex-wrap: wrap; justify-content: end; gap: .5rem; }

  @media (max-width: 850px) {
    .editor { grid-template-columns: minmax(0, 1fr); padding-block: 1rem; }
    .form-vaga > .primario { justify-self: start; }
  }
  @media (max-width: 540px) {
    .topo-conteudo { align-items: flex-start; flex-direction: column; gap: .8rem; }
    .topo-conteudo, .editor, .abas { padding-inline: .8rem; }
    .painel-cabecalho, .painel-rodape, .form-vaga, .vagas-salvas { padding-inline: .75rem; }
  }
`;
