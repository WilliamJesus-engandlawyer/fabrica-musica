"""Uso: julgar.py pasta_da_execucao saida.json [teto_copia]
1) descarte técnico  2) alarme de cópia  3) ranking CLAP (texto e referências)."""
import glob
import json
import os
import random
import re
import sys

import numpy as np
import comum

MODELO_CLAP = "laion/larger_clap_music"


def ler(caminho):
    with open(caminho, encoding="utf-8-sig") as f:
        return json.load(f)


def notas_clap(caminhos, descricao, refs):
    """Nota = média das semelhanças com a descrição e com as referências."""
    import torch
    import librosa
    from transformers import ClapModel, ClapProcessor

    modelo = ClapModel.from_pretrained(MODELO_CLAP).eval()
    proc = ClapProcessor.from_pretrained(MODELO_CLAP)

    def audio(caminho):
        y, _ = librosa.load(caminho, sr=48000, mono=True)
        n = 480000  # janelas de 10 s no começo, meio e fim
        inicios = sorted({0, max(0, (len(y) - n) // 2), max(0, len(y) - n)})
        entrada = proc(audios=[y[i : i + n] for i in inicios], sampling_rate=48000, return_tensors="pt")
        v = modelo.get_audio_features(**entrada)
        v = torch.nn.functional.normalize(v, dim=-1).mean(dim=0)
        return torch.nn.functional.normalize(v, dim=0)

    with torch.no_grad():
        texto = proc(text=[descricao], return_tensors="pt", padding=True, truncation=True)
        t = torch.nn.functional.normalize(modelo.get_text_features(**texto), dim=-1)[0]
        vr = [audio(r) for r in refs]
        notas = []
        for c in caminhos:
            v = audio(c)
            nota = float(v @ t)
            if vr:
                nota = (nota + float(np.mean([float(v @ r) for r in vr]))) / 2
            notas.append(nota)
    return notas


def julgar(candidatas, ficha, refs, teto, usar_clap=True):
    dados_refs = [(y, comum.sequencia(y)) for y in (comum.carregar(r) for r in refs)]
    versoes = []
    for nome, caminho in candidatas:
        y = comum.carregar(caminho)
        motivos = comum.defeitos(y, ficha.get("duracao_s"), ficha.get("bpm"))
        copia = 0.0
        if dados_refs:
            seq = comum.sequencia(y)
            copia = max(1.0 if comum.mesmo_audio(y, ry) else comum.semelhanca_melodica(seq, rs) for ry, rs in dados_refs)
        versoes.append({"nome": nome, "motivos": motivos, "semelhanca_referencia": round(copia, 3),
                        "possivel_copia": copia >= teto, "nota": None})
        print(f"  {nome}: {'; '.join(motivos) or 'ok'}{' (POSSÍVEL CÓPIA)' if copia >= teto else ''}")

    boas = [v for v in versoes if not v["motivos"]]
    ranking = False
    if usar_clap and boas:
        try:
            caminhos = dict(candidatas)
            for v, n in zip(boas, notas_clap([caminhos[v["nome"]] for v in boas], ficha["descricao"], refs)):
                v["nota"] = n
            ranking = True
        except Exception as e:  # sem CLAP ainda há o descarte técnico, e o relatório avisa
            print(f"  AVISO: ranking CLAP indisponível: {e}")
    boas.sort(key=lambda v: (v["possivel_copia"], -(v["nota"] or 0)))
    melhores = [v["nome"] for v in boas[:5]]
    descartadas = [v["nome"] for v in versoes if v["motivos"]] or [v["nome"] for v in boas[5:]]
    return {"versoes": versoes, "melhores": melhores, "ranking_usado": ranking,
            "sorteada": random.choice(descartadas) if descartadas else None}


def main():
    pasta, saida = sys.argv[1], sys.argv[2]
    teto = float(sys.argv[3]) if len(sys.argv) > 3 else 0.75
    ficha = ler(os.path.join(pasta, "ficha.json"))
    refs = [r for r in ler(os.path.join(pasta, "execucao.json")).get("refs", []) if os.path.exists(r)]
    candidatas = [
        (os.path.splitext(os.path.basename(p))[0], p)
        for p in sorted(glob.glob(os.path.join(glob.escape(pasta), "versoes", "*.wav")))
        if re.fullmatch(r"v\d+\.wav", os.path.basename(p))
    ]
    resultado = julgar(candidatas, ficha, refs, teto)
    with open(saida, "w", encoding="utf-8") as f:
        json.dump(resultado, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
