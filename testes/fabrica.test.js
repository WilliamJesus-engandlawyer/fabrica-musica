// Testes sem GPU, com respostas falsas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { validarFicha } from '../src/ficha.js';
import { criarFicha } from '../src/diretor.js';
import * as musico from '../src/musico.js';
import { criarExecucao, procurarIncompleta, gerarItens, pronta } from '../src/execucao.js';
import { placar, pedidoCru } from '../src/testecego.js';

const boa = { titulo: 'x', descricao: 'sad piano that grows into strings', letra: '[Instrumental]', idioma_vocal: 'pt', bpm: 90, tom: 'D minor', compasso: '4', duracao_s: 120 };
const cfg = { url_ollama: 'http://x', modelo_diretor: 'q', modelo_dit: 'acestep-v15-turbo', usar_lm: true, passos: 8, tempo_maximo_por_musica_min: 1 };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'fab-'));

test('ficha: aceita válida e recusa inválidas', () => {
  assert.ok(validarFicha(boa).ok);
  for (const ruim of [{ bpm: 20 }, { duracao_s: 700 }, { compasso: '5' }, { descricao: 'piano at 90 BPM slowly' }, { descricao: 'piano in D minor slowly' }]) {
    assert.equal(validarFicha({ ...boa, ...ruim }).ok, false, JSON.stringify(ruim));
  }
});

const ollamaFalso = (respostas) => {
  let n = 0;
  const f = async () => ({ ok: true, json: async () => ({ message: { content: respostas[Math.min(n++, respostas.length - 1)] } }) });
  f.chamadas = () => n;
  return f;
};

test('diretor: corrige na segunda tentativa', async () => {
  const f = ollamaFalso(['nada', JSON.stringify(boa)]);
  assert.equal((await criarFicha('a', { cfg, fetchFn: f })).bpm, 90);
  assert.equal(f.chamadas(), 2);
});

test('diretor: desiste depois de 2 correções', async () => {
  const f = ollamaFalso(['{}']);
  await assert.rejects(criarFicha('a', { cfg, fetchFn: f }), /3 tentativas/);
  assert.equal(f.chamadas(), 3);
});

async function apiFalsa(status, fn) {
  const recebidos = [];
  const s = http.createServer((req, res) => {
    const partes = [];
    req.on('data', (d) => partes.push(d));
    req.on('end', () => {
      recebidos.push({ url: req.url, tipo: req.headers['content-type'], corpo: Buffer.concat(partes).toString('latin1') });
      if (req.url.startsWith('/v1/audio')) return res.end(Buffer.alloc(4000, 1));
      const data = req.url === '/release_task'
        ? { task_id: 't1' }
        : [{ task_id: 't1', status, result: JSON.stringify([{ file: '/v1/audio?path=a.wav', dit_model: 'turbo' }]) }];
      res.end(JSON.stringify({ data, code: 200, error: null }));
    });
  });
  await new Promise((r) => s.listen(0, r));
  try { await fn(`http://127.0.0.1:${s.address().port}`, recebidos); } finally { s.close(); }
}

test('api: interpreta result e baixa o áudio', () => apiFalsa(1, async (url) => {
  const dest = path.join(tmp(), 'a.wav');
  const item = await musico.gerar(url, musico.montarPedido(boa, 1, cfg), dest, { limiteMs: 5000, intervaloMs: 5 });
  assert.equal(item.dit_model, 'turbo');
  assert.equal(fs.statSync(dest).size, 4000);
}));

test('api: status 2 vira erro', () => apiFalsa(2, async (url) => {
  await assert.rejects(musico.aguardar(url, 't1', { limiteMs: 5000, intervaloMs: 5 }), /falhou/);
}));

test('api: tempo esgotado', () => apiFalsa(0, async (url) => {
  await assert.rejects(musico.aguardar(url, 't1', { limiteMs: 30, intervaloMs: 5 }), /Tempo esgotado/);
}));

test('api: áudio de entrada é enviado como arquivo', () => apiFalsa(1, async (url, recebidos) => {
  const ref = path.join(tmp(), 'r.wav');
  fs.writeFileSync(ref, 'abc');
  await musico.criarTarefa(url, { prompt: 'p', use_cot_caption: false }, { reference_audio: ref });
  assert.match(recebidos[0].tipo, /multipart/);
  assert.match(recebidos[0].corpo, /name="reference_audio"/);
  assert.doesNotMatch(recebidos[0].corpo, /reference_audio_path/);
}));

test('retomada: falha no meio não perde as prontas', async () => {
  const raiz = tmp();
  const { pasta } = criarExecucao({ ideia: 'i', versoes: 3 }, raiz);
  const itens = [1, 2, 3].map((n) => ({ nome: `v0${n}`, pedido: { seed: n } }));
  let chamadas = 0;
  const gerar = (falhar) => async (_u, pedido, destino) => {
    chamadas++;
    if (falhar && pedido.seed === 2) throw new Error('boom');
    fs.writeFileSync(destino, 'w');
    return {};
  };
  assert.deepEqual(await gerarItens({ cfg, pasta, itens, gerar: gerar(true) }), ['v02']);
  assert.equal(procurarIncompleta('i', raiz).pasta, pasta);
  chamadas = 0;
  await gerarItens({ cfg, pasta, itens, gerar: gerar(false) });
  assert.equal(chamadas, 1);
  assert.ok(pronta(pasta, 'v02'));
});

test('teste cego: ideia crua sem bpm/tom e placar correto', () => {
  const p = pedidoCru('ideia', 7, 60, cfg);
  assert.equal(p.prompt, 'ideia');
  assert.equal('bpm' in p, false);
  const pares = [{ id: 1, x: { lado: 'A' }, y: { lado: 'B' } }, { id: 2, x: { lado: 'B' }, y: { lado: 'A' } }];
  assert.deepEqual(placar(pares, { 1: 'y', 2: 'x' }), { A: 0, B: 2, empate: 0 });
});
