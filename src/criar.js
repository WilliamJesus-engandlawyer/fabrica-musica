import fs from 'node:fs';
import path from 'node:path';
import { config, lerJson, gravarJson, rodarPython, perguntar, abrir, listarReferencias, registrar } from './util.js';
import { procurarIncompleta, criarExecucao, gerarItens, pronta, nomeVersao } from './execucao.js';
import { criarFicha } from './diretor.js';
import { montarPedido } from './musico.js';
import { garantirOllama, descarregarOllama, iniciarAce } from './gpu.js';
import { escreverRelatorio } from './relatorio.js';
import { consertar, exportar, resolverVersao } from './consertar.js';

async function analisarReferencias(pasta, refs, interativo) {
  const arq = path.join(pasta, 'referencias.json');
  if (fs.existsSync(arq)) return lerJson(arq);
  console.log(`Analisando ${refs.length} referência(s)...`);
  await rodarPython('analisar.py', [arq, ...refs]);
  const a = lerJson(arq);
  console.log('\nBPM é a velocidade (batidas por minuto); tom é o "centro" de notas da música. São estimativas.');
  console.log('O BPM pode sair dobrado ou pela metade.');
  if (!interativo) return a;
  a.comum.bpm = Number(await perguntar('BPM para usar', a.comum.bpm));
  a.comum.tom = await perguntar('Tom para usar', a.comum.tom);
  gravarJson(arq, a);
  return a;
}

const contextoDe = (a) =>
  a ? `bpm about ${a.comum.bpm}; key ${a.comum.tom}; energy over time (0 to 1, start to end): ${a.comum.energia.join(', ')}` : '';

export async function criar(ideia, { versoes = 10, duracao, nova = false, interativo = true, referencias } = {}) {
  const cfg = config();
  let exec = nova ? null : procurarIncompleta(ideia);
  if (exec) {
    console.log(`Continuando de onde parou: ${path.basename(exec.pasta)}`);
    versoes = Math.max(versoes, exec.estado.versoes);
  } else {
    exec = criarExecucao({ ideia, versoes, duracao: duracao ?? null, refs: referencias ?? listarReferencias() });
  }
  const { pasta, estado } = exec;
  estado.versoes = versoes;
  gravarJson(path.join(pasta, 'execucao.json'), estado);

  const refs = estado.refs.filter((r) => fs.existsSync(r));
  const analise = refs.length ? await analisarReferencias(pasta, refs, interativo) : null;

  const arqFicha = path.join(pasta, 'ficha.json');
  if (!fs.existsSync(arqFicha)) {
    console.log('O diretor está montando a ficha...');
    await garantirOllama(cfg);
    gravarJson(arqFicha, await criarFicha(ideia, { cfg, contexto: contextoDe(analise), duracao: estado.duracao ?? undefined }));
  }
  const ficha = lerJson(arqFicha);
  console.log(`\nFicha: "${ficha.titulo}" | ${ficha.duracao_s} s | ${ficha.bpm} BPM | ${ficha.tom}\n${ficha.descricao}\n`);

  const itens = Array.from({ length: versoes }, (_, i) => ({
    nome: nomeVersao(i + 1),
    pedido: montarPedido(ficha, estado.seedBase + i, cfg),
    // reference_audio copia timbre e jeito de tocar, não a melodia. Alterna entre as referências.
    arquivos: refs.length ? { reference_audio: refs[i % refs.length] } : undefined,
  }));

  if (itens.some((i) => !pronta(pasta, i.nome))) {
    await descarregarOllama(cfg);
    const ace = await iniciarAce(cfg);
    try {
      await gerarItens({ url: ace.url, cfg, pasta, itens });
    } finally {
      await ace.parar();
    }
  }

  const prontas = itens.map((i) => i.nome).filter((n) => pronta(pasta, n));
  if (!prontas.length) throw new Error('Nenhuma versão foi gerada. Veja log.jsonl na pasta da execução e acestep.log.');
  if (prontas.length === versoes) {
    estado.completa = true;
    gravarJson(path.join(pasta, 'execucao.json'), estado);
  } else {
    console.log(`Ficaram ${versoes - prontas.length} faltando. Rode com a mesma ideia para completar.`);
  }

  let juiz = null;
  try {
    console.log('O juiz está ouvindo as versões...');
    const arqJuiz = path.join(pasta, 'juiz.json');
    await rodarPython('julgar.py', [pasta, arqJuiz, cfg.teto_copia]);
    juiz = lerJson(arqJuiz);
  } catch (e) {
    console.log(`O juiz falhou (${e.message}). O relatório vai mostrar tudo sem ordem.`);
    registrar(pasta, { evento: 'falha_juiz', erro: e.message });
  }

  abrir(escreverRelatorio(pasta, { ficha, versoes: prontas, juiz }));
  console.log(`\nPasta desta execução: ${pasta}`);
  if (!interativo) return pasta;

  const resposta = await perguntar('Ouça o relatório. Número da melhor versão (Enter para decidir depois)');
  if (!resposta) return pasta;
  let atual;
  try {
    atual = resolverVersao(pasta, resposta);
  } catch (e) {
    console.log(`${e.message} Use o menu "Consertar" depois.`);
    return pasta;
  }
  exportar(pasta, atual);

  while ((await perguntar('Consertar algum trecho? (s/n)', 'n')).toLowerCase() === 's') {
    try {
      const de = Number(await perguntar('Começa no segundo'));
      const ate = Number(await perguntar('Termina no segundo'));
      atual = (await consertar(pasta, atual, de, ate)) ?? atual;
    } catch (e) {
      console.log(e.message);
    }
  }
  return pasta;
}
