// A = ideia crua direto no ACE-Step. B = passando pelo diretor. Mesmas seeds e duração.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, lerJson, gravarJson, rodarPython, perguntar, abrir, EXECUCOES, novoId } from './util.js';
import { gerarItens, pronta } from './execucao.js';
import { criarFicha } from './diretor.js';
import { montarPedido } from './musico.js';
import { garantirOllama, descarregarOllama, iniciarAce } from './gpu.js';
import { pagina } from './relatorio.js';

export function placar(pares, votos) {
  const r = { A: 0, B: 0, empate: 0 };
  for (const par of pares) {
    const v = votos[par.id];
    if (v === 'x') r[par.x.lado]++;
    else if (v === 'y') r[par.y.lado]++;
    else if (v === 'e') r.empate++;
  }
  return r;
}

export const pedidoCru = (ideia, seed, duracao, cfg) =>
  montarPedido({ descricao: ideia, letra: '[Instrumental]', duracao_s: duracao }, seed, cfg);

function incompleto() {
  if (!fs.existsSync(EXECUCOES)) return null;
  return fs.readdirSync(EXECUCOES).sort().reverse()
    .filter((id) => id.startsWith('cego-'))
    .map((id) => path.join(EXECUCOES, id))
    .find((p) => lerJson(path.join(p, 'teste.json'), null)?.completo === false) ?? null;
}

export async function testeCego() {
  const cfg = config();
  let pasta = incompleto();
  if (pasta) console.log('Continuando o teste cego anterior.');
  else {
    console.log('\nTeste cego: 5 ideias, comparando ACE-Step sozinho com a fábrica.');
    console.log('As duas saem sem voz, para a comparação ser justa.');
    const padrao = [
      'tema triste que explode no final',
      'trilha alegre para um vídeo de viagem',
      'música calma para estudar em dia de chuva',
      'perseguição tensa de filme de ação',
      'samba lento e nostálgico',
    ];
    const ideias = [];
    for (let i = 0; i < 5; i++) ideias.push(await perguntar(`Ideia ${i + 1}`, padrao[i]));
    const porIdeia = Math.max(1, Math.floor(Number(await perguntar('Versões por ideia, em cada lado', 2))) || 2);
    const duracao = Math.min(600, Math.max(10, Math.floor(Number(await perguntar('Duração em segundos', 60))) || 60));
    pasta = path.join(EXECUCOES, novoId('cego-'));
    fs.mkdirSync(pasta, { recursive: true });
    gravarJson(path.join(pasta, 'teste.json'), { ideias, porIdeia, duracao, seedBase: crypto.randomInt(1e9), completo: false });
  }
  const teste = lerJson(path.join(pasta, 'teste.json'));

  const fichas = lerJson(path.join(pasta, 'fichas.json'), []);
  if (fichas.length < teste.ideias.length) {
    await garantirOllama(cfg);
    for (let i = fichas.length; i < teste.ideias.length; i++) {
      console.log(`Diretor: ficha ${i + 1} de ${teste.ideias.length}...`);
      fichas.push(await criarFicha(teste.ideias[i], { cfg, duracao: teste.duracao, instrumental: true }));
      gravarJson(path.join(pasta, 'fichas.json'), fichas);
    }
  }

  const itens = [];
  teste.ideias.forEach((ideia, i) => {
    for (let k = 0; k < teste.porIdeia; k++) {
      const seed = teste.seedBase + i * 100 + k;
      itens.push({ nome: `i${i}-k${k}-A`, pedido: pedidoCru(ideia, seed, teste.duracao, cfg) });
      itens.push({ nome: `i${i}-k${k}-B`, pedido: montarPedido(fichas[i], seed, cfg) });
    }
  });
  if (itens.some((i) => !pronta(pasta, i.nome))) {
    await descarregarOllama(cfg);
    const ace = await iniciarAce(cfg);
    try {
      await gerarItens({ url: ace.url, cfg, pasta, itens });
    } finally {
      await ace.parar();
    }
  }
  if (itens.some((i) => !pronta(pasta, i.nome))) {
    console.log('Ainda faltam versões. Rode o teste cego de novo para completar.');
    return;
  }

  const arqGabarito = path.join(pasta, 'gabarito.json');
  if (!fs.existsSync(arqGabarito)) {
    const cego = path.join(pasta, 'cego');
    fs.mkdirSync(cego, { recursive: true });
    const pares = [];
    const lista = [];
    for (let i = 0; i < teste.ideias.length; i++) {
      for (let k = 0; k < teste.porIdeia; k++) {
        const lados = crypto.randomInt(2) ? ['A', 'B'] : ['B', 'A'];
        const [x, y] = lados.map((lado) => {
          const arquivo = `${crypto.randomBytes(5).toString('hex')}.wav`;
          lista.push([path.join(pasta, 'versoes', `i${i}-k${k}-${lado}.wav`), path.join(cego, arquivo)]);
          return { lado, arquivo };
        });
        pares.push({ ideia: teste.ideias[i], x, y });
      }
    }
    for (let i = pares.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [pares[i], pares[j]] = [pares[j], pares[i]];
    }
    pares.forEach((p, n) => { p.id = n + 1; });
    const arqLista = path.join(pasta, 'volume.json');
    gravarJson(arqLista, lista);
    await rodarPython('audio.py', ['normalizar', arqLista]);
    gravarJson(arqGabarito, pares);
  }
  const pares = lerJson(arqGabarito);
  const pag = path.join(pasta, 'teste-cego.html');
  fs.writeFileSync(pag, pagina('Teste cego', pares.map((p) =>
    `<div class="c"><b>Par ${p.id}</b> <small>${p.ideia.replace(/[<>&]/g, '')}</small>
<p>X</p><audio controls preload="none" src="cego/${p.x.arquivo}"></audio>
<p>Y</p><audio controls preload="none" src="cego/${p.y.arquivo}"></audio></div>`).join('\n')));
  abrir(pag);
  console.log('\nNão abra o gabarito.json antes de votar.');

  const arqVotos = path.join(pasta, 'votos.json');
  const votos = lerJson(arqVotos, {});
  for (const p of pares) {
    while (!votos[p.id]) {
      const v = (await perguntar(`Par ${p.id}: qual é melhor? x, y ou e (empate)`)).toLowerCase();
      if (['x', 'y', 'e'].includes(v)) votos[p.id] = v;
      gravarJson(arqVotos, votos);
    }
  }
  const r = placar(pares, votos);
  gravarJson(path.join(pasta, 'placar.json'), r);
  teste.completo = true;
  gravarJson(path.join(pasta, 'teste.json'), teste);
  console.log(`\nPLACAR  ACE-Step sozinho (A): ${r.A}  |  Fábrica (B): ${r.B}  |  Empates: ${r.empate}`);
  console.log('São poucas amostras: é um indício, não uma prova.');
  if (r.B <= r.A) console.log('A fábrica NÃO ganhou. Vale revisar o diretor (src/diretor.js) antes de investir mais.');
}
