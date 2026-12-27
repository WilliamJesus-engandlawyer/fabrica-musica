import fs from 'node:fs';
import path from 'node:path';
import {lerJson, listarReferencias} from './util.js';
import {criar} from './criar.js';

async function executar(){
  const {ideia,versoes,duracao,refs}=lerJson(process.argv[2]);
  const permitidas=listarReferencias(true);
  if(!ideia?.trim() || !Number.isInteger(versoes) || versoes<1 || versoes>50 ||
    !Number.isInteger(duracao) || duracao<10 || duracao>600 ||
    !Array.isArray(refs) || refs.length>5 || refs.some(p=>!permitidas.includes(p)))
    throw Error('Confira a ideia, a duração, as versões e as referências.');
  console.log('Pedido recebido:', ideia.length, 'caracteres,', duracao, 's,', versoes, 'versão(ões).');
  for(const ref of refs) console.log('Referência:',path.basename(ref));
  if(process.argv[3]==='--validar') return console.log('Pedido validado.');
  const pasta=await criar(ideia,{versoes,duracao,referencias:refs,interativo:false,nova:true});
  const estado=lerJson(path.join(pasta,'execucao.json'));
  console.log(estado.completa?'Concluído.':'Resultado parcial. Veja as falhas acima.');
}
executar().then(()=>process.stdout.write('',()=>process.exit(0)),e=>{console.error('ERRO:',e.message,e.cause?.message||'');process.stderr.write('',()=>process.exit(1))});