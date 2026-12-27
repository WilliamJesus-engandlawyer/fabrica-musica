"""audio.py emendar original novo de ate saida
audio.py normalizar lista.json   (lista de [entrada, saida])"""
import json
import sys

import numpy as np
import soundfile as sf


def emendar(original, novo, de, ate, saida, fusao=0.25):
    a, sr = sf.read(original, always_2d=True, dtype="float64")
    b, sr2 = sf.read(novo, always_2d=True, dtype="float64")
    if sr != sr2 or a.shape[1] != b.shape[1]:
        raise SystemExit("Os dois áudios têm formatos diferentes; não dá para emendar.")
    i, f = int(round(de * sr)), min(len(a), int(round(ate * sr)))
    if i >= f or len(b) < f - int(0.5 * sr):
        raise SystemExit("O áudio novo não cobre o trecho pedido.")
    f = min(f, len(b))
    # O ACE-Step pode devolver o áudio com outro volume. Se fora do trecho for a mesma música,
    # ajusta o volume do novo pelo que há em comum.
    fora = np.ones(min(len(a), len(b)), dtype=bool)
    fora[i:f] = False
    x, y = a[: len(fora)][fora].ravel(), b[: len(fora)][fora].ravel()
    if len(x) > sr and x.std() > 1e-4 and y.std() > 1e-4 and np.corrcoef(x, y)[0, 1] > 0.8:
        b = b * float(np.dot(x, y) / np.dot(y, y))
    peso = np.zeros(len(a))
    peso[i:f] = 1.0
    n = min(int(fusao * sr), (f - i) // 2)
    rampa = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n))
    if i > 0:
        peso[i : i + n] = rampa
    if f < len(a):
        peso[f - n : f] = rampa[::-1]
    out = a.copy()
    out[i:f] = a[i:f] * (1 - peso[i:f, None]) + b[i:f] * peso[i:f, None]
    sf.write(saida, out, sr, subtype=sf.info(original).subtype)


def normalizar(lista, alvo_db=-18.0):
    """Mesmo volume médio para todos, sem passar do limite."""
    with open(lista, encoding="utf-8") as f:
        pares = json.load(f)
    audios = [sf.read(entrada, always_2d=True) for entrada, _ in pares]
    alvo = 10 ** (alvo_db / 20)
    # se algum fosse estourar, baixa o alvo de TODOS, para continuarem iguais
    for y, _ in audios:
        rms, pico = np.sqrt(np.mean(y ** 2)), np.abs(y).max()
        if rms > 1e-6:
            alvo = min(alvo, 0.98 * rms / pico)
    for (y, sr), (_, saida) in zip(audios, pares):
        rms = np.sqrt(np.mean(y ** 2))
        sf.write(saida, y * (alvo / rms) if rms > 1e-6 else y, sr, subtype="PCM_16")


if __name__ == "__main__":
    comando, *args = sys.argv[1:]
    if comando == "emendar":
        emendar(args[0], args[1], float(args[2]), float(args[3]), args[4])
    elif comando == "normalizar":
        normalizar(args[0])
    else:
        raise SystemExit("comando desconhecido")
