"""Uso: analisar.py saida.json ref1 [ref2 ...]"""
import json
import os
import sys
from collections import Counter

import numpy as np
import comum


def juntar(itens):
    """O que as referências têm em comum."""
    bpms = [i["bpm"] for i in itens if i["bpm"]]
    if bpms:
        base = bpms[0]
        # aproxima valores dobrados/pela metade do primeiro antes da mediana
        bpms = [min((b / 2, b, b * 2), key=lambda x: abs(x - base)) for b in bpms]
    return {
        "bpm": int(round(float(np.median(bpms)))) if bpms else 90,
        "tom": Counter(i["tom"] for i in itens).most_common(1)[0][0],
        "energia": [round(float(v), 2) for v in np.mean([i["energia"] for i in itens], axis=0)],
    }


def main():
    saida, *refs = sys.argv[1:]
    itens = []
    for caminho in refs:
        y = comum.carregar(caminho)
        b = comum.bpm(y)
        item = {"arquivo": os.path.basename(caminho), "bpm": round(b) if b else None,
                "tom": comum.tom(y), "energia": comum.energia(y)}
        print(f"  {item['arquivo']}: BPM {item['bpm']}, tom {item['tom']}")
        itens.append(item)
    with open(saida, "w", encoding="utf-8") as f:
        json.dump({"referencias": itens, "comum": juntar(itens)}, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
