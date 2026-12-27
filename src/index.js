import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { config, lerJson, perguntar, abrir, EXECUCOES, REFERENCIAS, listarReferencias } from './util.js';
import { criar } from './criar.js';
import { consertar } from './consertar.js';
import { testeCego } from './testecego.js';
import { criarExecucao, gerarItens, pronta } from './execucao.js';
import { montarPedido } from './musico.js';
import { iniciarAce, descarregarOllama, vram } from './gpu.js';

const inteiro = (v, padrao, min, max) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : padrao;
};

function pastaDe(id) {
  const p = path.isAbsolute(id) ? id : path.join(EXECUCOES, id);
  if (!fs.existsSync(path.join(p, 'ficha.json'))) throw new Error(`Execução não encontrada: ${id}`);
  return p;
}

// Fase 1: o ACE-Step sozinho, 30 s e depois 120 s, medindo tempo e memória.
async function verificar() {
  const cfg = config();
  const v = await vram();
  console.log(v ? `Placa de vídeo: ${v.total} MB no total, ${v.livre} MB livres.` : 'Não consegui ler a placa NVIDIA (nvidia-smi).');
  const { pasta, estado } = criarExecucao({ ideia: 'verificacao', versoes: 2, refs: [] });
  const base = { descricao: 'calm instrumental piano with soft strings, warm and slowly building', letra: '[Instrumental]', idioma_vocal: 'en', bpm: 80, tom: 'C major', compasso: '4' };
  const itens = [30, 120].map((s) => ({ nome: `teste-${s}s`, pedido: montarPedido({ ...base, duracao_s: s }, estado.seedBase + s, cfg) }));
  await descarregarOllama(cfg);
  const ace = await iniciarAce(cfg);
  try {
    await gerarItens({ url: ace.url, cfg, pasta, itens });
  } finally {
    await ace.parar();
  }
  console.log('\nResultado:');
  for (const i of itens) {
    if (!pronta(pasta, i.nome)) { console.log(`  ${i.nome}: FALHOU`); continue; }
    const info = lerJson(path.join(pasta, 'versoes', `${i.nome}.json`));
    console.log(`  ${i.nome}: ${info.tempo_s} s, pico ${info.pico_vram_mb ?? '?'} MB`);
  }
  abrir(path.join(pasta, 'versoes'));
}

async function menu() {
  for (;;) {
    console.log(`
==============================
      FÁBRICA DE MÚSICA
==============================
 1) Criar música
 2) Consertar um trecho
 3) Teste cego (a fábrica é melhor que o ACE-Step sozinho?)
 4) Teste de funcionamento (faça este primeiro)
 5) Abrir a pasta de referências (${listarReferencias().length} áudio(s))
 6) Abrir a pasta de resultados
 0) Sair`);
    const op = await perguntar('Escolha');
    try {
      if (op === '0') return;
      if (op === '1') {
        const ideia = await perguntar('\nDescreva sua ideia em uma linha (para vários parágrafos, use PAINEL.bat)');
        if (!ideia) continue;
        const versoes = inteiro(await perguntar('Quantas versões', 10), 10, 1, 50);
        const duracao = inteiro(await perguntar('Duração em segundos (Enter = o diretor decide)'), undefined, 10, 600);
        await criar(ideia, { versoes, duracao });
      } else if (op === '2') {
        const ids = fs.existsSync(EXECUCOES) ? fs.readdirSync(EXECUCOES).filter((i) => fs.existsSync(path.join(EXECUCOES, i, 'ficha.json'))).sort().reverse() : [];
        if (!ids.length) { console.log('Ainda não há músicas.'); continue; }
        ids.slice(0, 10).forEach((id, n) => console.log(` ${n + 1}) ${id} - ${lerJson(path.join(EXECUCOES, id, 'ficha.json')).titulo}`));
        const id = ids[Number(await perguntar('Qual música', 1)) - 1];
        if (!id) continue;
        const versao = await perguntar('Versão (número, ou nome como aparece no relatório)');
        const de = Number(await perguntar('Começa no segundo'));
        const ate = Number(await perguntar('Termina no segundo'));
        await consertar(pastaDe(id), versao, de, ate);
      } else if (op === '3') await testeCego();
      else if (op === '4') await verificar();
      else if (op === '5') abrir(REFERENCIAS);
      else if (op === '6') { fs.mkdirSync(EXECUCOES, { recursive: true }); abrir(EXECUCOES); }
    } catch (e) {
      console.log(`\nERRO: ${e.message}`);
    }
  }
}

async function principal() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      versoes: { type: 'string' }, duracao: { type: 'string' }, nova: { type: 'boolean' },
      de: { type: 'string' }, ate: { type: 'string' },
    },
  });
  const [a, b, c] = positionals;
  if (!a) return menu();
  if (a === 'consertar') return consertar(pastaDe(b), c, Number(values.de), Number(values.ate));
  if (a === 'testecego') return testeCego();
  if (a === 'verificar') return verificar();
  return criar(a, {
    versoes: inteiro(values.versoes, 10, 1, 50),
    duracao: inteiro(values.duracao, undefined, 10, 600),
    nova: values.nova,
  });
}

principal().then(() => process.exit(0), (e) => {
  console.error(`\nERRO: ${e.message}`);
  process.exit(1);
});
