import fs from 'node:fs';
import path from 'node:path';
import { EXECUCOES, lerJson, gravarJson, registrar, novoId } from './util.js';
import * as musico from './musico.js';
import { medirPico } from './gpu.js';

export const nomeVersao = (i) => `v${String(i).padStart(2, '0')}`;

export function procurarIncompleta(ideia, raiz = EXECUCOES) {
  if (!fs.existsSync(raiz)) return null;
  for (const id of fs.readdirSync(raiz).sort().reverse()) {
    const pasta = path.join(raiz, id);
    const e = lerJson(path.join(pasta, 'execucao.json'), null);
    if (e && e.ideia === ideia && !e.completa) return { pasta, estado: e };
  }
  return null;
}

export function criarExecucao(dados, raiz = EXECUCOES) {
  const pasta = path.join(raiz, novoId());
  fs.mkdirSync(path.join(pasta, 'versoes'), { recursive: true });
  const estado = { ...dados, seedBase: Math.floor(Math.random() * 1e9), completa: false };
  gravarJson(path.join(pasta, 'execucao.json'), estado);
  return { pasta, estado };
}

export const pronta = (pasta, nome) =>
  fs.existsSync(path.join(pasta, 'versoes', `${nome}.wav`)) && fs.existsSync(path.join(pasta, 'versoes', `${nome}.json`));

// Gera uma lista de itens {nome, pedido, arquivos}. Pula o que já existe.
export async function gerarItens({ url, cfg, pasta, itens, gerar = musico.gerar }) {
  fs.mkdirSync(path.join(pasta, 'versoes'), { recursive: true });
  const falhas = [];
  let seguidas = 0;
  for (const [n, item] of itens.entries()) {
    if (pronta(pasta, item.nome)) continue;
    console.log(`Gerando ${n + 1} de ${itens.length}...`);
    const destino = path.join(pasta, 'versoes', `${item.nome}.wav`);
    const inicio = Date.now();
    try {
      const { resultado, pico_vram_mb } = await medirPico(() =>
        gerar(url, item.pedido, destino, { arquivos: item.arquivos, limiteMs: cfg.tempo_maximo_por_musica_min * 60000 }));
      const info = {
        nome: item.nome,
        seed: item.pedido.seed,
        pedido: item.pedido,
        arquivos: item.arquivos ?? {},
        modelo: resultado.dit_model ?? cfg.modelo_dit,
        modelo_lm: resultado.lm_model ?? null,
        tempo_s: Math.round((Date.now() - inicio) / 1000),
        pico_vram_mb,
      };
      gravarJson(path.join(pasta, 'versoes', `${item.nome}.json`), info);
      registrar(pasta, { evento: 'gerada', nome: item.nome, tempo_s: info.tempo_s, pico_vram_mb });
      console.log(`  pronta em ${info.tempo_s} s${pico_vram_mb ? `, pico de ${pico_vram_mb} MB de vídeo` : ''}.`);
      seguidas = 0;
    } catch (e) {
      falhas.push(item.nome);
      registrar(pasta, { evento: 'falha', nome: item.nome, erro: e.message });
      console.log(`  FALHOU: ${e.message}`);
      if (++seguidas >= 3) {
        console.log('Três falhas seguidas: parando. O que já ficou pronto está salvo.');
        break;
      }
    }
  }
  return falhas;
}
