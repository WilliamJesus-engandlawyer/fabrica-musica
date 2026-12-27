import { validarFicha, esquemaJson } from './ficha.js';

const SISTEMA = `You are a music director. Turn the user's idea into one JSON "ficha" for the ACE-Step music model.
Rules:
- titulo: short title in the user's language.
- descricao: in ENGLISH. Style, emotion, instruments, timbre and how the song evolves over time. Be specific and coherent. No contradicting styles. Never mention BPM, key or time signature here.
- letra: ORIGINAL lyrics only, never copy or paraphrase existing songs. Use section tags such as [verse], [chorus], [bridge]. If the song has no voice, write exactly [Instrumental]. Lyrics must agree with descricao and fit the duration.
- idioma_vocal: 2-letter code of the lyrics language (pt, en, fr...).
- bpm: integer 30-300. tom: like "D minor" or "F# major". compasso: "2", "3", "4" or "6".
- duracao_s: integer 10-600.
Answer with the JSON object only.`;

export function extrairJson(texto) {
  const limpo = String(texto).replace(/<think>[\s\S]*?<\/think>/g, '');
  const i = limpo.indexOf('{');
  const f = limpo.lastIndexOf('}');
  if (i < 0 || f <= i) throw new Error('a resposta não contém JSON');
  return JSON.parse(limpo.slice(i, f + 1));
}

export async function criarFicha(ideia, { cfg, contexto = '', duracao, instrumental = false, fetchFn = fetch }) {
  let pedido = `Idea: ${ideia}`;
  if (contexto) pedido += `\n\nWhat the user's reference songs have in common (follow it):\n${contexto}`;
  if (duracao) pedido += `\n\nduracao_s must be ${duracao}.`;
  if (instrumental) pedido += '\nThe song is instrumental: letra must be exactly [Instrumental].';

  const mensagens = [
    { role: 'system', content: SISTEMA },
    { role: 'user', content: pedido },
  ];
  let ultimoErro = '';
  // 1 tentativa + 2 correções
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const corpo = {
      model: cfg.modelo_diretor,
      messages: mensagens,
      stream: false,
      format: esquemaJson(),
      keep_alive: '5m',
      options: { num_ctx: 4096, temperature: 0.8 },
    };
    // Algumas versões do Ollama ignoram "format" com think=false; por isso a última tentativa não envia.
    if (tentativa < 2) corpo.think = false;
    const resp = await fetchFn(`${cfg.url_ollama}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    if (!resp.ok) throw new Error(`O Ollama respondeu ${resp.status}: ${await resp.text()}`);
    const conteudo = (await resp.json()).message?.content ?? '';
    try {
      const dados = extrairJson(conteudo);
      if (duracao) dados.duracao_s = duracao;
      if (instrumental) dados.letra = '[Instrumental]';
      const r = validarFicha(dados);
      if (r.ok) return r.ficha;
      ultimoErro = r.erro;
    } catch (e) {
      ultimoErro = e.message;
    }
    mensagens.push(
      { role: 'assistant', content: conteudo },
      { role: 'user', content: `Invalid ficha: ${ultimoErro}. Send the corrected JSON only.` },
    );
  }
  throw new Error(`O diretor não conseguiu montar uma ficha válida em 3 tentativas. Último erro: ${ultimoErro}`);
}
