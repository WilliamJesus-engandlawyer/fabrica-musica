// Todas as chamadas à API do ACE-Step ficam aqui.
import fs from 'node:fs';
import path from 'node:path';
import { esperar } from './util.js';

export function montarPedido(ficha, seed, cfg, extra = {}) {
  const pedido = {
    prompt: ficha.descricao,
    lyrics: ficha.letra,
    vocal_language: ficha.idioma_vocal,
    bpm: ficha.bpm,
    key_scale: ficha.tom,
    time_signature: ficha.compasso,
    audio_duration: ficha.duracao_s,
    model: cfg.modelo_dit,
    task_type: 'text2music',
    thinking: Boolean(cfg.usar_lm),
    use_cot_caption: false,
    use_cot_language: false,
    inference_steps: cfg.passos,
    batch_size: 1,
    use_random_seed: false,
    seed,
    audio_format: 'wav',
    ...extra,
  };
  return Object.fromEntries(Object.entries(pedido).filter(([, v]) => v !== undefined && v !== null));
}

async function chamar(url, opcoes) {
  const resp = await fetch(url, opcoes);
  const texto = await resp.text();
  if (!resp.ok) throw new Error(`ACE-Step respondeu ${resp.status}: ${texto.slice(0, 500)}`);
  const json = JSON.parse(texto);
  if (json.error || (json.code && json.code !== 200)) throw new Error(`ACE-Step: ${json.error || json.code}`);
  return json.data;
}

// Arquivos são ENVIADOS (multipart): a API recusa caminhos absolutos do seu computador.
export async function criarTarefa(base, pedido, arquivos = {}) {
  let opcoes;
  const anexos = Object.entries(arquivos).filter(([, v]) => v);
  if (anexos.length) {
    const form = new FormData();
    for (const [k, v] of Object.entries(pedido)) form.append(k, String(v));
    for (const [campo, arq] of anexos) form.append(campo, new Blob([fs.readFileSync(arq)]), 'audio' + path.extname(arq));
    opcoes = { method: 'POST', body: form };
  } else {
    opcoes = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pedido) };
  }
  const data = await chamar(`${base}/release_task`, opcoes);
  if (!data?.task_id) throw new Error('ACE-Step não devolveu task_id.');
  return data.task_id;
}

export async function aguardar(base, id, { limiteMs, intervaloMs = 2000 }) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    const data = await chamar(`${base}/query_result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task_id_list: [id] }),
    });
    const tarefa = data?.find((t) => t.task_id === id);
    if (tarefa?.status === 1) {
      const itens = JSON.parse(tarefa.result);
      if (!itens[0]?.file) throw new Error('ACE-Step disse sucesso, mas não devolveu áudio.');
      return itens[0];
    }
    if (tarefa?.status === 2) throw new Error(`ACE-Step falhou: ${String(tarefa.result).slice(0, 500)}`);
    await esperar(intervaloMs);
  }
  throw new Error('Tempo esgotado esperando o ACE-Step.');
}

export async function baixar(base, arquivo, destino) {
  const resp = await fetch(new URL(arquivo, base));
  if (!resp.ok) throw new Error(`Falha ao baixar o áudio (${resp.status}).`);
  const bytes = Buffer.from(await resp.arrayBuffer());
  if (bytes.length < 1000) throw new Error('O áudio baixado veio vazio.');
  fs.writeFileSync(destino + '.part', bytes);
  fs.renameSync(destino + '.part', destino);
}

export async function gerar(base, pedido, destino, { arquivos, limiteMs, intervaloMs } = {}) {
  const id = await criarTarefa(base, pedido, arquivos);
  const item = await aguardar(base, id, { limiteMs, intervaloMs });
  await baixar(base, item.file, destino);
  return item;
}
