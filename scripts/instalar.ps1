# Instalador da Fábrica de Música (Windows 10/11 com placa NVIDIA).
# Pode ser rodado de novo: o que já estiver pronto é pulado.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Raiz = Split-Path -Parent $PSScriptRoot
$Cfg = Get-Content -Raw -Encoding UTF8 (Join-Path $Raiz 'config.json') | ConvertFrom-Json
$Ace = [IO.Path]::GetFullPath((Join-Path $Raiz $Cfg.pasta_acestep))
$Ferr = Join-Path $Raiz 'ferramentas'
$Temp = Join-Path $Raiz 'ferramentas\_temp'
$Marca = Join-Path $Raiz 'instalado.ok'
# Versão do ACE-Step conferida com este programa.
$AceCommit = '2e59c9d00d62c86ddb3d3b779203a20663f001f7'

function Titulo($t) { Write-Host "`n=== $t ===" -ForegroundColor Cyan }
function Autorizar($t) {
    $r = Read-Host "$t Continuar? (S/N)"
    if ($r -notmatch '^[sSyY]') { throw 'Instalação cancelada por você. Pode rodar de novo quando quiser.' }
}
function Checar($oque) { if ($LASTEXITCODE -ne 0) { throw "Falhou: $oque (código $LASTEXITCODE). Rode o instalador de novo." } }
function Baixar($url, $destino) {
    Write-Host "Baixando $url"
    if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
        & curl.exe -L --fail --retry 3 --progress-bar -o $destino $url
        Checar "download de $url"
    } else {
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $destino
    }
}
function Extrair($zip, $destino) {
    if (Test-Path $destino) { Remove-Item -Recurse -Force $destino }
    Expand-Archive -Path $zip -DestinationPath $destino -Force
}

try {
    Remove-Item $Marca -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force -Path $Ferr, $Temp | Out-Null

    Titulo 'Verificando o computador'
    $so = Get-CimInstance Win32_OperatingSystem
    $build = [int]$so.BuildNumber
    $ram = [math]::Round($so.TotalVisibleMemorySize / 1MB)
    $livre = [math]::Round((Get-PSDrive -Name ($Raiz.Substring(0, 1))).Free / 1GB)
    $gpu = $null
    if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
        $gpu = (& nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader) | Select-Object -First 1
    }
    Write-Host "Sistema:     $($so.Caption) (compilação $build)"
    Write-Host "Memória RAM: $ram GB"
    Write-Host "Disco livre: $livre GB"
    Write-Host "Placa:       $(if ($gpu) { $gpu } else { 'NVIDIA não encontrada' })"
    Write-Host "Pasta:       $Raiz"
    if (-not [Environment]::Is64BitOperatingSystem) { throw 'É preciso um Windows de 64 bits.' }
    if (-not $gpu) { throw 'Não encontrei a placa NVIDIA. Instale o driver mais novo em nvidia.com/drivers e rode de novo.' }
    if ($build -lt 19045) { Write-Host 'AVISO: o Ollama pede Windows 10 versão 22H2. Atualize pelo Windows Update.' -ForegroundColor Yellow }
    if ($ram -lt 16) { Write-Host 'AVISO: menos de 16 GB de RAM. Pode ficar muito lento ou faltar memória.' -ForegroundColor Yellow }
    if ($livre -lt 40) { Autorizar 'AVISO: recomendo pelo menos 40 GB livres.' }
    if ($Raiz.Length -gt 60) { Write-Host 'AVISO: caminho longo. Se algo falhar, mova a pasta para C:\FabricaMusica.' -ForegroundColor Yellow }

    Titulo 'O que vai ser baixado (tamanhos aproximados)'
    Write-Host '  Node.js e uv (ficam dentro da pasta)     ~60 MB'
    Write-Host '  ACE-Step: programa e bibliotecas         ~5 GB'
    Write-Host '  ACE-Step: modelos de música              ~12 GB'
    Write-Host '  Ollama (instalado no Windows)            ~1 a 2 GB'
    Write-Host '  Qwen 3.5 9B (o "diretor")                ~6,6 GB'
    Write-Host '  Analisador e juiz (com o modelo CLAP)    ~2 GB'
    Autorizar 'Total perto de 30 GB. Pode levar horas, dependendo da internet.'

    Titulo '1/6 Node.js e uv'
    $node = Join-Path $Ferr 'node\node.exe'
    if (-not (Test-Path $node)) {
        $base = 'https://nodejs.org/dist/latest-v22.x'
        $sums = Join-Path $Temp 'SHASUMS256.txt'
        Baixar "$base/SHASUMS256.txt" $sums
        $linha = Get-Content $sums | Where-Object { $_ -match 'node-v[\d.]+-win-x64\.zip$' } | Select-Object -First 1
        $hash, $nome = $linha -split '\s+'
        $zip = Join-Path $Temp $nome
        Baixar "$base/$nome" $zip
        if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $hash) { throw 'O download do Node veio corrompido. Rode de novo.' }
        Extrair $zip (Join-Path $Temp 'node')
        Remove-Item -Recurse -Force (Join-Path $Ferr 'node') -ErrorAction SilentlyContinue
        Move-Item (Join-Path $Temp "node\$($nome -replace '\.zip$','')") (Join-Path $Ferr 'node')
    }
    # A biblioteca do programa (zod) não vem no repositório: instala na versão travada.
    if (-not (Test-Path (Join-Path $Raiz 'node_modules\zod\package.json'))) {
        Push-Location $Raiz
        & (Join-Path $Ferr 'node\npm.cmd') ci --omit=dev --no-audit --no-fund
        Checar 'instalar as bibliotecas do Node'
        Pop-Location
    }
    $uv = Join-Path $Ferr 'uv\uv.exe'
    if (-not (Test-Path $uv)) {
        $zip = Join-Path $Temp 'uv.zip'
        Baixar 'https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip' $zip
        Extrair $zip (Join-Path $Ferr 'uv')
    }

    Titulo '2/6 ACE-Step (programa)'
    if (-not (Test-Path (Join-Path $Ace 'pyproject.toml'))) {
        $zip = Join-Path $Temp 'ace.zip'
        Baixar "https://github.com/ace-step/ACE-Step-1.5/archive/$AceCommit.zip" $zip
        Extrair $zip (Join-Path $Temp 'ace')
        if (Test-Path $Ace) { throw "A pasta $Ace já existe, mas está incompleta. Apague ou renomeie essa pasta e rode de novo." }
        Move-Item (Join-Path $Temp "ace\ACE-Step-1.5-$AceCommit") $Ace
    }
    Push-Location $Ace
    & $uv sync --python 3.11
    Checar 'instalar as bibliotecas do ACE-Step'

    Titulo '3/6 Modelos de música'
    & $uv run --no-sync acestep-download --model $Cfg.modelo_lm
    Checar 'baixar os modelos do ACE-Step'
    Pop-Location

    Titulo '4/6 Analisador e juiz'
    $venv = Join-Path $Raiz 'analise\.venv'
    $py = Join-Path $venv 'Scripts\python.exe'
    if (-not (Test-Path $py)) {
        & $uv venv --python 3.11 $venv
        Checar 'criar o ambiente Python'
    }
    & $uv pip install --python $py torch --index-url https://download.pytorch.org/whl/cpu
    Checar 'instalar o PyTorch (CPU)'
    & $uv pip install --python $py -r (Join-Path $Raiz 'analise\requirements.txt')
    Checar 'instalar as bibliotecas de análise'
    & $py -c "from transformers import ClapModel, ClapProcessor as P; m='laion/larger_clap_music'; ClapModel.from_pretrained(m); P.from_pretrained(m); print('CLAP pronto')"
    Checar 'baixar o modelo CLAP'

    Titulo '5/6 Ollama'
    $ollama = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
    if (-not (Test-Path $ollama)) {
        $achado = Get-Command ollama -ErrorAction SilentlyContinue
        if ($achado) { $ollama = $achado.Source }
    }
    if (-not (Test-Path $ollama)) {
        Autorizar 'O Ollama será instalado no Windows.'
        $setup = Join-Path $Temp 'OllamaSetup.exe'
        Baixar 'https://ollama.com/download/OllamaSetup.exe' $setup
        $assin = Get-AuthenticodeSignature $setup
        if ($assin.Status -ne 'Valid') { throw 'A assinatura do instalador do Ollama não confere. Baixe manualmente em ollama.com.' }
        $instalador = Start-Process -FilePath $setup -ArgumentList '/SILENT' -PassThru
        # Aguarde apenas o instalador, pois o aplicativo continua na bandeja.
        if (-not $instalador.WaitForExit(600000)) { throw 'O instalador do Ollama demorou mais de 10 minutos. Confira a janela dele e tente novamente.' }
        if ($instalador.ExitCode -ne 0) { throw "Falha ao instalar o Ollama (codigo $($instalador.ExitCode))." }
        $ollama = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
        if (-not (Test-Path $ollama)) { throw 'O Ollama não foi instalado. Instale por ollama.com e rode de novo.' }
    }

    Titulo '6/6 Modelo do diretor (Qwen)'
    $url = $Cfg.url_ollama
    function Vivo { try { Invoke-RestMethod "$url/api/version" -TimeoutSec 3 | Out-Null; $true } catch { $false } }
    if (-not (Vivo)) {
        Start-Process -FilePath $ollama -ArgumentList 'serve' -WindowStyle Hidden
        for ($i = 0; $i -lt 60 -and -not (Vivo); $i++) { Start-Sleep 1 }
    }
    & $ollama pull $Cfg.modelo_diretor
    Checar 'baixar o Qwen (se o erro falar em versão, atualize o Ollama)'

    Remove-Item -Recurse -Force $Temp -ErrorAction SilentlyContinue
    Set-Content -Path $Marca -Value (Get-Date -Format s)
    Write-Host "`nTUDO PRONTO. No menu, faça primeiro a opção 4 (teste de funcionamento)." -ForegroundColor Green
    exit 0
}
catch {
    Write-Host "`nERRO: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
