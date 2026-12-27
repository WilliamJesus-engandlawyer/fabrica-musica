// Regra de ouro: só um modelo na GPU por vez.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync, execFile } from 'node:child_process';
import { esperar, ferramenta, RAIZ } from './util.js';

const meus = new Set(); // só encerramos o que nós abrimos

export function vram() {
  return new Promise((ok) => {
    execFile('nvidia-smi', ['--query-gpu=memory.used,memory.free,memory.total', '--format=csv,noheader,nounits'], (e, saida) => {
      if (e) return ok(null);
      const [usada, livre, total] = saida.split('\n')[0].split(',').map(Number);
      ok({ usada, livre, total });
    });
  });
}

export async function medirPico(fn) {
  let pico = 0;
  const amostrar = async () => { pico = Math.max(pico, (await vram())?.usada ?? 0); };
  const t = setInterval(amostrar, 1500);
  try {
    const resultado = await fn();
    await amostrar();
    return { resultado, pico_vram_mb: pico || null };
  } finally {
    clearInterval(t);
  }
}

function matar(p) {
  if (!p || p.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
  else try { process.kill(-p.pid, 'SIGKILL'); } catch { p.kill('SIGKILL'); }
}

function encerrarTudo() { for (const p of meus) matar(p); }
process.on('exit', encerrarTudo);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { encerrarTudo(); process.exit(130); });

async function responde(url) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(3000) })).ok; } catch { return false; }
}

function portaOcupada(porta) {
  return new Promise((ok) => {
    const s = net.connect({ port: porta, host: '127.0.0.1' });
    s.once('connect', () => { s.destroy(); ok(true); });
    s.once('error', () => ok(false));
  });
}

function caminhoOllama() {
  const win = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe');
  return fs.existsSync(win) ? win : 'ollama';
}

export async function garantirOllama(cfg) {
  if (await responde(`${cfg.url_ollama}/api/version`)) return;
  console.log('Abrindo o Ollama...');
  const p = spawn(caminhoOllama(), ['serve'], { stdio: 'ignore', detached: process.platform !== 'win32' });
  let erro;
  p.on('error', (e) => { erro = e; });
  meus.add(p);
  for (let i = 0; i < 60; i++) {
    if (erro) break;
    if (await responde(`${cfg.url_ollama}/api/version`)) return;
    await esperar(1000);
  }
  throw new Error('Não consegui abrir o Ollama. Rode o instalador de novo ou abra o Ollama pelo menu Iniciar.');
}

export async function descarregarOllama(cfg) {
  if (!(await responde(`${cfg.url_ollama}/api/version`))) return;
  const carregados = async () => (await (await fetch(`${cfg.url_ollama}/api/ps`)).json()).models ?? [];
  for (const m of await carregados()) {
    await fetch(`${cfg.url_ollama}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: m.name, keep_alive: 0 }),
    });
  }
  for (let i = 0; i < 30; i++) {
    if (!(await carregados()).length) return;
    await esperar(1000);
  }
  throw new Error('O Qwen não saiu da memória da placa de vídeo.');
}

export async function iniciarAce(cfg) {
  const porta = cfg.porta_acestep;
  const url = `http://127.0.0.1:${porta}`;
  if (!fs.existsSync(cfg.pasta_acestep)) throw new Error(`ACE-Step não encontrado em ${cfg.pasta_acestep}. Rode o instalador.`);
  if (await portaOcupada(porta)) {
    throw new Error(`Já existe um programa usando a porta ${porta}. Feche o outro ACE-Step (ou a outra janela da Fábrica) e tente de novo.`);
  }
  const antes = await vram();
  if (antes && antes.livre < 6000) console.log(`AVISO: só ${antes.livre} MB de memória de vídeo livres. Feche jogos, navegador e outros programas pesados.`);

  console.log('Ligando o ACE-Step (na primeira vez pode demorar bastante)...');
  const log = fs.createWriteStream(path.join(RAIZ, 'acestep.log'), { flags: 'a' });
  const p = spawn(ferramenta('uv'), ['run', '--no-sync', 'acestep-api', '--host', '127.0.0.1', '--port', String(porta)], {
    cwd: cfg.pasta_acestep,
    detached: process.platform !== 'win32',
    env: {
      ...process.env,
      PYTHONUTF8: '1',
      ACESTEP_CONFIG_PATH: cfg.modelo_dit,
      ACESTEP_LM_MODEL_PATH: cfg.modelo_lm,
      ACESTEP_LM_BACKEND: 'pt',
      ACESTEP_OFFLOAD_TO_CPU: 'true',
      ACESTEP_INIT_LLM: cfg.usar_lm ? 'true' : 'false',
      ACESTEP_NO_INIT: 'false',
    },
  });
  meus.add(p);
  let carregando = true;
  let erro;
  const saida = (d) => { log.write(d); if (carregando) process.stdout.write(d); };
  p.stdout.on('data', saida);
  p.stderr.on('data', saida);
  p.on('error', (e) => { erro = e; });

  const parar = async () => {
    matar(p);
    meus.delete(p);
    for (let i = 0; i < 30; i++) {
      const agora = await vram();
      if (!antes || !agora || agora.usada <= antes.usada + 600) return;
      await esperar(1000);
    }
    console.log('AVISO: a memória de vídeo não voltou ao normal depois de fechar o ACE-Step.');
  };

  const fim = Date.now() + cfg.tempo_maximo_inicio_min * 60000;
  while (Date.now() < fim) {
    if (erro || p.exitCode !== null) throw new Error('O ACE-Step fechou sozinho. Veja o final do arquivo acestep.log.');
    try {
      const r = await (await fetch(`${url}/health`, { signal: AbortSignal.timeout(3000) })).json();
      if (r.data?.models_initialized) {
        if (cfg.usar_lm && !r.data.llm_initialized) console.log('AVISO: o LM do ACE-Step não carregou. Se der erro, mude "usar_lm" para false em config.json.');
        carregando = false;
        console.log('ACE-Step pronto.');
        return { url, parar };
      }
    } catch { /* ainda subindo */ }
    await esperar(3000);
  }
  await parar();
  throw new Error('O ACE-Step não ficou pronto a tempo. Veja acestep.log.');
}
