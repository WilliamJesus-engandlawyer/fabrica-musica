# 🎵 Fábrica de Música

**Um estúdio de música com IA que roda inteiro no seu computador.** Você descreve uma ideia em português; a fábrica escreve a ficha musical, gera várias versões, descarta as que saíram com defeito e entrega um relatório para você ouvir e escolher.

Depois de instalada, não usa nuvem, não pede chave de API e não cobra por música.

![Painel da Fábrica de Música](docs/painel.png)

## Como funciona

Três modelos de IA trabalham em sequência, cada um com um papel:

```mermaid
flowchart LR
    I([Sua ideia]) --> D
    R([Referências<br/>opcionais]) --> A[Analisador<br/>librosa]
    A -->|BPM, tom, energia| D[Diretor<br/>Qwen 3.5 9B]
    D -->|ficha validada| M[Músico<br/>ACE-Step 1.5]
    R -->|timbre| M
    M -->|várias versões| J[Juiz<br/>CLAP + filtros]
    J --> H([Relatório<br/>para ouvir])
    H -->|refazer só um trecho| M
```

1. **Analisador:** mede a velocidade, o tom e a curva de energia das músicas de referência.
2. **Diretor:** um modelo de linguagem transforma a ideia numa ficha com estilo, letra, BPM, tom, compasso e duração. A ficha é conferida por um esquema; se vier errada, o erro volta para o modelo corrigir.
3. **Músico:** o ACE-Step gera cada versão com uma semente (*seed*) própria, para dar para repetir depois.
4. **Juiz:** descarta silêncio longo, distorção, duração errada e BPM fora do pedido; avisa quando a melodia ficou parecida demais com uma referência; e ordena o resto pela semelhança com a descrição.
5. **Você:** ouve, dá nota e decide. A palavra final não é da IA.

![Relatório de uma música gerada](docs/relatorio.png)

## O que ela faz

- **Criar música** a partir de texto, cantada ou instrumental, de 10 segundos a 10 minutos, com até 50 versões por ideia.
- **Consertar um trecho:** refaz só o intervalo escolhido. Fora dele, o áudio original fica igual, amostra por amostra.
- **Teste cego:** compara a fábrica com o ACE-Step sozinho, sem dizer qual é qual, para saber se o diretor ajuda de verdade.
- **Continuar de onde parou:** se a luz cair no meio, repita a mesma ideia no menu; o que já ficou pronto não é gerado de novo.

## Desempenho medido

Seis músicas de 3min30s, geradas numa RTX 4060 de 8 GB:

| Medida | Resultado |
|---|---|
| Tempo para gerar cada música | 90 a 100 segundos |
| Pico de memória de vídeo em uso na placa | 7,0 a 7,7 GB |

O tempo não inclui carregar os modelos nem a avaliação do juiz.

## Decisões de engenharia

- **Um modelo por vez na placa de vídeo.** O diretor e o músico não cabem juntos em 8 GB. O programa tira um da memória, confere que saiu e só então liga o outro ([`src/gpu.js`](src/gpu.js)).
- **A resposta da IA nunca é aceita sem conferir.** A ficha passa por um esquema Zod, com até três tentativas ([`src/diretor.js`](src/diretor.js), [`src/ficha.js`](src/ficha.js)).
- **Alarme de cópia.** Compara as notas da música gerada com as referências nas 12 transposições e em velocidades um pouco diferentes ([`analise/comum.py`](analise/comum.py)).
- **Queda no meio não estraga arquivo.** Tudo é gravado num arquivo temporário e só depois renomeado.
- **Testes sem placa de vídeo.** As APIs são simuladas e o juiz é testado com áudio sintético.

## Tecnologias

| Parte | Tecnologia |
|---|---|
| Programa | Node.js 22, Zod |
| Análise e juiz | Python 3.11, librosa, PyTorch (CPU), CLAP |
| Modelos | ACE-Step 1.5 (música), Qwen 3.5 9B via Ollama (texto) |
| Interface | WPF em PowerShell, menu no terminal, relatório em HTML |

## Instalar

Precisa de Windows 10 (22H2) ou 11, placa NVIDIA com o driver atualizado, 16 GB de RAM e uns 40 GB livres. Só foi testada numa placa de 8 GB.

```bat
cd C:\
git clone https://github.com/WilliamJesus-engandlawyer/fabrica-musica.git
cd fabrica-musica
ABRIR-FABRICA.bat
```

Na primeira vez, o instalador mostra o que vai baixar (perto de 30 GB) e pede sua autorização. O ACE-Step fica numa pasta ao lado, e o Ollama é instalado no Windows. Se a internet cair, é só abrir de novo.

Depois de instalada:

- `PAINEL.bat` abre o painel da foto;
- `ABRIR-FABRICA.bat` abre o menu com todas as opções. Comece pela opção 4, o teste de funcionamento.

O guia completo, com a solução de problemas e como desinstalar, está no [`LEIA-ME.txt`](LEIA-ME.txt).

## Testes

```bat
ferramentas\node\node.exe --test testes/fabrica.test.js
analise\.venv\Scripts\python.exe -m unittest discover testes
```

## Estrutura

```
src/          o programa: diretor, músico, controle da placa, relatório, teste cego
analise/      análise de áudio e juiz, em Python
scripts/      instalador e painel
testes/       testes em Node e em Python
referencias/  suas músicas de referência (ficam só no seu computador)
```

## Direitos autorais

Este repositório não traz nenhuma música nem modelo de IA. Use como referência só áudio seu ou com permissão, e não imite a voz de uma pessoa real sem autorização. O alarme de cópia ajuda, mas não é garantia legal.

O [ACE-Step](https://github.com/ace-step/ACE-Step-1.5), o [Ollama](https://ollama.com), o Qwen e o [CLAP](https://huggingface.co/laion/larger_clap_music) são projetos de terceiros, baixados das fontes oficiais, cada um com a própria licença.

---

Feito por [William Jesus](https://github.com/WilliamJesus-engandlawyer).
