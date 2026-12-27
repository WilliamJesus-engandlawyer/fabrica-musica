import { z } from 'zod';

const PROIBIDO_NA_DESCRICAO = [
  [/\b\d{2,3}\s*bpm\b|\bbpm\b/i, 'a descricao não pode citar BPM (use o campo bpm)'],
  [/\b[A-G](#|b)?[\s-](major|minor)\b/, 'a descricao não pode citar o tom (use o campo tom)'],
  [/\b[2346]\/[48]\b|time signature/i, 'a descricao não pode citar o compasso (use o campo compasso)'],
];

export const Ficha = z.object({
  titulo: z.string().min(1),
  descricao: z.string().min(10).superRefine((texto, ctx) => {
    for (const [re, mensagem] of PROIBIDO_NA_DESCRICAO) {
      if (re.test(texto)) ctx.addIssue({ code: 'custom', message: mensagem });
    }
  }),
  letra: z.string().min(1),
  idioma_vocal: z.string().regex(/^[a-z]{2}$/, 'use código de 2 letras, como pt ou en'),
  bpm: z.number().int().min(30).max(300),
  tom: z.string().regex(/^[A-G](#|b)? (major|minor)$/, 'use o formato "D minor" ou "F# major"'),
  compasso: z.enum(['2', '3', '4', '6']),
  duracao_s: z.number().int().min(10).max(600),
});

export const esquemaJson = () => z.toJSONSchema(Ficha);

export function validarFicha(dados) {
  const r = Ficha.safeParse(dados);
  if (r.success) return { ok: true, ficha: r.data };
  return { ok: false, erro: r.error.issues.map((i) => `${i.path.join('.') || 'ficha'}: ${i.message}`).join('; ') };
}
