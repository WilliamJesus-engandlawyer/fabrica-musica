import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXECUCOES = path.join(RAIZ, 'execucoes');
export const REFERENCIAS = path.join(RAIZ, 'referencias');

export function lerJson(arq, padrao) {
  try {
    return JSON.parse(fs.readFileSync(arq, 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    if (e.code === 'ENOENT' && padrao !== undefined) return padrao;
    throw new Error(`Não consegui ler ${arq}: ${e.message}`);
  }
}

// Grava em arquivo temporário e renomeia: uma queda no meio não corrompe nada.
export function gravarJson(arq, dados) {
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  fs.writeFileSync(arq + '.tmp', JSON.stringify(dados, null, 2));
  fs.renameSync(arq + '.tmp', arq);
}

export function config() {
  const c = lerJson(path.join(RAIZ, 'config.json'));
  c.pasta_acestep = path.resolve(RAIZ, c.pasta_acestep);
  return c;
}

export function registrar(pasta, evento) {
  fs.appendFileSync(path.join(pasta, 'log.jsonl'), JSON.stringify({ quando: new Date().toISOString(), ...evento }) + '\n');
}

export async function perguntar(texto, padrao = '') {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.on('SIGINT', () => process.exit(130));
  try {
    const r = (await rl.question(padrao !== '' ? `${texto} [${padrao}]: ` : `${texto}: `)).trim();
    return r || String(padrao);
  } finally {
    rl.close();
  }
}

export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export function ferramenta(nome) {
  const exe = process.platform === 'win32' ? `${nome}.exe` : nome;
  const local = path.join(RAIZ, 'ferramentas', nome, exe);
  return fs.existsSync(local) ? local : nome;
}

export function python() {
  const v = process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python'];
  const p = path.join(RAIZ, 'analise', '.venv', ...v);
  if (fs.existsSync(p)) return p;
  return process.platform === 'win32' ? 'python' : 'python3';
}

export function rodarPython(script, args) {
  return new Promise((ok, falha) => {
    const p = spawn(python(), [path.join(RAIZ, 'analise', script), ...args.map(String)], {
      stdio: 'inherit',
      env: { ...process.env, PYTHONUTF8: '1' },
    });
    p.on('error', (e) => falha(new Error(`Não consegui abrir o Python: ${e.message}`)));
    p.on('exit', (c) => (c === 0 ? ok() : falha(new Error(`${script} terminou com erro (código ${c}).`))));
  });
}

export function abrir(arquivo) {
  if (process.platform === 'win32') execFile('explorer.exe', [arquivo], () => {});
  else console.log(`Abra no navegador: ${arquivo}`);
}

export function listarReferencias(todasPermitidas = false) {
  if (!fs.existsSync(REFERENCIAS)) return [];
  const todas = fs
    .readdirSync(REFERENCIAS)
    .filter((f) => /\.(wav|mp3|flac|ogg)$/i.test(f))
    .sort()
    .map((f) => path.join(REFERENCIAS, f));
  if (todasPermitidas) return todas;
  if (todas.length > 5) console.log('Há mais de 5 referências; vou usar só as 5 primeiras.');
  return todas.slice(0, 5);
}

export function novoId(prefixo = '') {
  const d = new Date();
  const n = (x) => String(x).padStart(2, '0');
  return `${prefixo}${d.getFullYear()}${n(d.getMonth() + 1)}${n(d.getDate())}-${n(d.getHours())}${n(d.getMinutes())}${n(d.getSeconds())}`;
}
