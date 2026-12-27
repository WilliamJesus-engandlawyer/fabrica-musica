"""Filtros do juiz com áudios sintéticos:  python -m unittest discover testes"""
import os
import sys
import tempfile
import unittest

import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "analise"))
import audio  # noqa: E402
import comum  # noqa: E402
import julgar  # noqa: E402

SR = comum.SR


def melodia(semente, seg=30):
    r = np.random.default_rng(semente)
    t = np.arange(SR // 2) / SR
    notas = [0.3 * np.sin(2 * np.pi * 220 * 2 ** (r.integers(0, 24) / 12) * t) * np.hanning(len(t)) for _ in range(seg * 2)]
    return np.concatenate(notas).astype("float32")


class TesteJuiz(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()

    def salvar(self, nome, y):
        p = os.path.join(self.d, nome)
        sf.write(p, y, SR, subtype="PCM_16")
        return p

    def test_referencia_como_candidata_e_copia(self):
        ref = self.salvar("ref.wav", melodia(1))
        outra = self.salvar("outra.wav", melodia(2))
        r = julgar.julgar([("v01", ref), ("v02", outra)], {"duracao_s": 30}, [ref], 0.75, usar_clap=False)
        por = {v["nome"]: v for v in r["versoes"]}
        self.assertTrue(por["v01"]["possivel_copia"])
        self.assertFalse(por["v02"]["possivel_copia"], por["v02"])
        self.assertEqual(r["melhores"][0], "v02")

    def test_copia_transposta(self):
        import librosa
        y = melodia(3)
        t = librosa.effects.pitch_shift(y, sr=SR, n_steps=3)
        self.assertGreater(comum.semelhanca_melodica(comum.sequencia(t), comum.sequencia(y)), 0.75)

    def test_descartes(self):
        self.assertIn("silêncio longo", comum.defeitos(np.zeros(SR * 30), 30, 90))
        self.assertIn("distorção por volume alto", comum.defeitos(np.clip(melodia(1) * 10, -1, 1), 30))
        self.assertTrue(any("duração" in m for m in comum.defeitos(melodia(1, 10), 30)))
        self.assertEqual(comum.defeitos(melodia(1), 30), [])

    def test_emenda_nao_mexe_fora_do_trecho(self):
        a = self.salvar("a.wav", melodia(1))
        b = self.salvar("b.wav", melodia(2))
        s = os.path.join(self.d, "s.wav")
        audio.emendar(a, b, 10, 15, s)
        x, y, z = (sf.read(p, dtype="int16")[0] for p in (a, b, s))
        np.testing.assert_array_equal(z[: 10 * SR], x[: 10 * SR])
        np.testing.assert_array_equal(z[15 * SR :], x[15 * SR :])
        np.testing.assert_array_equal(z[11 * SR : 14 * SR], y[11 * SR : 14 * SR])


if __name__ == "__main__":
    unittest.main()
