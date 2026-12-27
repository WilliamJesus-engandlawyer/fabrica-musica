import fs from 'node:fs';
import path from 'node:path';
import { config, lerJson, gravarJson, rodarPython, perguntar, abrir, registrar } from './util.js';
import { gerarItens, pronta, nomeVersao } from './execucao.js';
import { montarPedido } from './musico.js';
import { iniciarAce, descarregarOllama } from './gpu.js';
import { pagina, cartao, esc } from './relatorio.js';

export function resolverVersao(pasta, texto) {
  const nome = /^\d+$/.test(texto) ? nomeVersao(Number(texto)) : String(texto).replace(/\.wav$/i, '');
  if (!/^[\w-]+$/.test(nome) || !fs.existsSync(path.join(pasta, 'versoes', `${nome}.wav`))) {
    throw new Error(`Não achei a versão "${texto}" nesta execução.`);
  }
  return nome;
}

export async function consertar(pasta, versao, de, ate) {
  const cfg = config();
  const nome = resolverVersao(pasta, versao);
  const ficha = lerJson(path.join(pasta, 'ficha.json'));
  if (!(de >= 0 && ate - de >= 3 && ate - de <= 90)) throw new Error('O trecho precisa ter entre 3 e 90 segundos.');
  if (ate > ficha.duracao_s) throw new Error(`A música tem ${ficha.duracao_s} s; o trecho passa do fim.`);

  const original = path.join(pasta, 'versoes', `${nome}.wav`);
  const rodada = `${nome}-conserto-${de}a${ate}`.replace(/\./g, '_');
  const seedBase = lerJson(path.join(pasta, 'execucao.json')).seedBase + 1000 + de;
  const itens = [1, 2, 3, 4].map((i) => ({
    nome: `${rodada}-bruto${i}`,
    pedido: montarPedido(ficha, seedBase + i, cfg, {
      task_type: 'repaint',
      thinking: false,
      repainting_start: de,
      repainting_end: ate,
      chunk_mask_mode: 'explicit',
    }),
    arquivos: { src_audio: original },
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

  // Fora do trecho fica o áudio original, amostra por amostra; só o miolo é trocado.
  const opcoes = [];
  for (const [i, item] of itens.entries()) {
    if (!pronta(pasta, item.nome)) continue;
    const saida = `${rodada}-${i + 1}`;
    await rodarPython('audio.py', ['emendar', original, path.join(pasta, 'versoes', `${item.nome}.wav`), de, ate, path.join(pasta, 'versoes', `${saida}.wav`)]);
    opcoes.push(saida);
  }
  if (!opcoes.length) throw new Error('Nenhuma alternativa foi gerada.');

  const pag = path.join(pasta, `${rodada}.html`);
  fs.writeFileSync(pag, pagina(`Conserto de ${nome}: ${de}s a ${ate}s`,
    `<p>${esc('Compare com o original. Só o trecho indicado muda.')}</p>` +
    cartao('original', `versoes/${nome}.wav`) +
    opcoes.map((o, i) => cartao(`alternativa ${i + 1}`, `versoes/${o}.wav`)).join('')));
  abrir(pag);

  const r = Number(await perguntar(`Qual aprovar? (1 a ${opcoes.length}, ou 0 para nenhuma)`, '0'));
  const escolhida = opcoes[r - 1];
  if (!escolhida) {
    console.log('Nada foi alterado. Você pode consertar de novo.');
    return null;
  }
  registrar(pasta, { evento: 'conserto_aprovado', de, ate, origem: nome, escolhida });
  exportar(pasta, escolhida);
  console.log(`Para consertar outro trecho desta, use a versão: ${escolhida}`);
  return escolhida;
}

export function exportar(pasta, nome) {
  const destino = path.join(pasta, 'FINAL.wav');
  fs.copyFileSync(path.join(pasta, 'versoes', `${nome}.wav`), destino);
  const notas = lerJson(path.join(pasta, 'notas.json'), {});
  gravarJson(path.join(pasta, 'notas.json'), { ...notas, escolha: nome });
  console.log(`\nWAV exportado: ${destino}`);
}
