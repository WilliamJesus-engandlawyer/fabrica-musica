import fs from 'node:fs';
import path from 'node:path';

export const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function pagina(titulo, corpo) {
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)}</title>
<style>
body{font-family:Segoe UI,system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#222;background:#fafafa}
.c{background:#fff;border:1px solid #ddd;border-radius:10px;padding:14px;margin:12px 0}
audio{width:100%}pre{white-space:pre-wrap;background:#f2f2f2;padding:10px;border-radius:6px}
input{width:5em;padding:4px}small{color:#666}button{padding:8px 14px}
</style></head><body>
<h1>${esc(titulo)}</h1>
${corpo}
</body></html>`;
}

export const cartao = (rotulo, src, detalhe = '') =>
  `<div class="c"><b>${esc(rotulo)}</b> <small>${esc(detalhe)}</small>
<audio controls preload="none" src="${esc(src)}"></audio>
Nota (0 a 10): <input type="number" min="0" max="10" data-v="${esc(rotulo)}"></div>`;

const scriptNotas = (chave) => `<p><button id="b">Salvar notas em arquivo</button></p>
<script>
const K=${JSON.stringify(chave)};let n={};try{n=JSON.parse(localStorage.getItem(K))||{}}catch{}
for(const i of document.querySelectorAll('input[data-v]')){if(n[i.dataset.v])i.value=n[i.dataset.v];
i.oninput=()=>{n[i.dataset.v]=i.value;try{localStorage.setItem(K,JSON.stringify(n))}catch{}}}
document.getElementById('b').onclick=()=>{const a=document.createElement('a');
a.href=URL.createObjectURL(new Blob([JSON.stringify(n,null,2)],{type:'application/json'}));a.download='notas.json';a.click()};
</script>`;

export function escreverRelatorio(pasta, { ficha, versoes, juiz }) {
  const porNome = new Map((juiz?.versoes ?? []).map((v) => [v.nome, v]));
  const detalhe = (n) => {
    const j = porNome.get(n);
    if (!j) return '';
    return [
      j.motivos?.length ? `descartada: ${j.motivos.join(', ')}` : '',
      j.possivel_copia ? 'POSSÍVEL CÓPIA da referência' : '',
      j.nota != null ? `nota do juiz ${j.nota.toFixed(3)}` : '',
    ].filter(Boolean).join(' · ');
  };
  const bloco = (nomes) => nomes.map((n) => cartao(n, `versoes/${n}.wav`, detalhe(n))).join('\n');
  let corpo = '';
  if (juiz) {
    corpo += `<h2>Melhores segundo o juiz</h2>${juiz.ranking_usado ? '' : '<p><b>Atenção:</b> o ranking por semelhança (CLAP) não rodou; a ordem abaixo não indica qualidade.</p>'}${bloco(juiz.melhores)}`;
    if (juiz.sorteada) corpo += `<h2>Uma descartada, sorteada (o juiz errou?)</h2>${bloco([juiz.sorteada])}`;
    const resto = versoes.filter((n) => !juiz.melhores.includes(n) && n !== juiz.sorteada);
    if (resto.length) corpo += `<details><summary>Todas as outras (${resto.length})</summary>${bloco(resto)}</details>`;
  } else {
    corpo += bloco(versoes);
  }
  corpo += scriptNotas(path.basename(pasta));
  corpo += `<h2>Ficha usada</h2><pre>${esc(JSON.stringify(ficha, null, 2))}</pre>`;
  const destino = path.join(pasta, 'relatorio.html');
  fs.writeFileSync(destino, pagina(ficha.titulo, corpo));
  return destino;
}
