"""Funções de análise de áudio. Tudo roda na CPU."""
import numpy as np
import librosa

SR = 22050
NOTAS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
MAIOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MENOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def carregar(caminho):
    y, _ = librosa.load(caminho, sr=SR, mono=True)
    return y


def bpm(y):
    tempo, batidas = librosa.beat.beat_track(y=y, sr=SR)
    tempo = float(np.atleast_1d(tempo)[0])
    return tempo if tempo > 0 and len(batidas) >= 8 else None


def tom(y):
    perfil = librosa.feature.chroma_cqt(y=y, sr=SR).mean(axis=1)
    melhor = max(
        (np.corrcoef(perfil, np.roll(base, i))[0, 1], f"{NOTAS[i]} {modo}")
        for base, modo in ((MAIOR, "major"), (MENOR, "minor"))
        for i in range(12)
    )
    return melhor[1]


def energia(y, partes=10):
    valores = np.array([np.sqrt(np.mean(p ** 2)) if len(p) else 0.0 for p in np.array_split(y, partes)])
    topo = valores.max() or 1.0
    return [round(float(v / topo), 2) for v in valores]


def sequencia(y):
    """Chroma (quais notas soam) 2 vezes por segundo."""
    hop = 512
    c = librosa.feature.chroma_cqt(y=y, sr=SR, hop_length=hop)
    passo = max(1, int(round(SR / hop / 2)))
    n = c.shape[1] // passo
    if n == 0:
        return np.zeros((12, 0))
    return c[:, : n * passo].reshape(12, n, passo).mean(axis=2)


def _normalizar(m):
    m = m - m.mean(axis=1, keepdims=True)
    norma = np.linalg.norm(m)
    return m / norma if norma > 1e-3 else None


def semelhanca_melodica(candidata, referencia, janela=40):
    """0 a 1: melhor trecho de ~20 s da candidata que aparece na referência,
    tentando as 12 transposições e pequenas diferenças de velocidade."""
    n = min(janela, candidata.shape[1], referencia.shape[1])
    if n < 8:
        return 0.0
    melhor = 0.0
    for fator in (0.94, 1.0, 1.06):
        total = int(referencia.shape[1] * fator)
        if total < n:
            continue
        idx = np.linspace(0, referencia.shape[1] - 1, total)
        ref = np.array([np.interp(idx, np.arange(referencia.shape[1]), linha) for linha in referencia])
        janelas = [_normalizar(ref[:, i : i + n]) for i in range(0, total - n + 1)]
        janelas = [j for j in janelas if j is not None]
        if not janelas:
            continue
        pilha = np.stack(janelas).reshape(len(janelas), -1)
        for ini in range(0, candidata.shape[1] - n + 1, n // 2):
            trecho = candidata[:, ini : ini + n]
            for t in range(12):
                c = _normalizar(np.roll(trecho, t, axis=0))
                if c is not None:
                    melhor = max(melhor, float((pilha @ c.ravel()).max()))
    return min(1.0, melhor)


def mesmo_audio(a, b):
    n = min(len(a), len(b))
    if n < SR or abs(len(a) - len(b)) > SR:
        return False
    return bool(np.abs(a[:n] - b[:n]).mean() < 1e-3 and np.abs(a[:n]).mean() > 1e-3)


def defeitos(y, duracao_pedida, bpm_pedido=None):
    motivos = []
    dur = len(y) / SR
    bloco = SR // 2
    rms = np.array([np.sqrt(np.mean(y[i : i + bloco] ** 2)) for i in range(0, max(1, len(y) - bloco + 1), bloco)])
    maior = atual = 0
    for silencio in rms < 10 ** (-50 / 20):
        atual = atual + 1 if silencio else 0
        maior = max(maior, atual)
    mudo = bool((rms < 10 ** (-50 / 20)).all())
    if mudo or maior * 0.5 > 5:
        motivos.append("silêncio longo")
    if np.mean(np.abs(y) >= 0.999) > 0.001:
        motivos.append("distorção por volume alto")
    if duracao_pedida and abs(dur - duracao_pedida) > max(3, 0.05 * duracao_pedida):
        motivos.append(f"duração errada ({dur:.0f}s)")
    if bpm_pedido and not mudo:
        medido = bpm(y)
        if medido and min(abs(medido * f - bpm_pedido) / bpm_pedido for f in (0.5, 1, 2)) > 0.10:
            motivos.append(f"BPM longe do pedido ({medido:.0f})")
    return motivos
