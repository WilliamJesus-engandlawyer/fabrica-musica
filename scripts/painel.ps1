param([switch]$Teste)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName PresentationFramework
$raiz=Split-Path $PSScriptRoot
Set-Location $raiz
[xml]$x=@"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Title="Fábrica de Música" Width="740" Height="860" MinWidth="630" MinHeight="540" Background="#10131C" Foreground="#F6F4FF" FontFamily="Segoe UI" WindowStartupLocation="CenterScreen">
<Window.Resources>
<Style TargetType="Button"><Setter Property="Padding" Value="16,10"/><Setter Property="Margin" Value="0,0,10,0"/><Setter Property="Background" Value="#31374C"/><Setter Property="Foreground" Value="White"/><Setter Property="BorderThickness" Value="0"/><Setter Property="Cursor" Value="Hand"/></Style>
</Window.Resources>
<ScrollViewer VerticalScrollBarVisibility="Auto"><DockPanel Margin="24">
<StackPanel DockPanel.Dock="Top">
<TextBlock Foreground="#83E3CE" FontWeight="Bold" Text="▂ ▅ ▇ ▃ ▆ ▂     ESTÚDIO LOCAL"/>
<TextBlock FontSize="33" FontWeight="SemiBold" Margin="0,5,0,20" Text="Fábrica de Música"/>
<Border Background="#202537" CornerRadius="10" Padding="18">
<DockPanel><Button DockPanel.Dock="Right" Name="Atualizar">Atualizar</Button>
<StackPanel><TextBlock Name="Status" FontSize="16" FontWeight="SemiBold" Foreground="#83E3CE"/><TextBlock Name="Detalhes" Foreground="#CDD1E2" Margin="0,5,0,0" TextWrapping="Wrap"/></StackPanel></DockPanel></Border>
<DockPanel Margin="0,10,0,6"><Button Name="Exemplo" Padding="8,4" DockPanel.Dock="Right">Exemplo de toada</Button><TextBlock VerticalAlignment="Center" Text="Sua ideia  •  Cole o texto completo, inclusive os parágrafos"/></DockPanel>
<TextBox Name="Ideia" Height="98" Padding="8" MaxLength="6000" Background="#191E2D" Foreground="White" CaretBrush="White" AcceptsReturn="True" TextWrapping="Wrap" VerticalScrollBarVisibility="Auto"/>
<WrapPanel Margin="0,10,0,8">
<TextBlock VerticalAlignment="Center" Text="Versões  "/><TextBox Name="Versoes" Width="40" Padding="4" Text="1"/>
<TextBlock VerticalAlignment="Center" Text="    Segundos  "/><TextBox Name="Duracao" Width="55" Padding="4" Text="210"/>
<TextBlock VerticalAlignment="Center" Text="    Referências   "/><Button Name="Importar" Padding="10,5">Adicionar áudio</Button>
</WrapPanel>
<ScrollViewer MaxHeight="65" VerticalScrollBarVisibility="Auto"><StackPanel Name="Escolhas"/></ScrollViewer>
<DockPanel Margin="0,10,0,6"><Button Name="Continuar" Background="#83E3CE" Foreground="#10131C" FontWeight="Bold">Criar música</Button><TextBlock Name="Fase" VerticalAlignment="Center" Text="Marque os áudios que deseja usar ou deixe todos desmarcados."/></DockPanel>
<TextBox Name="Log" IsReadOnly="True" TextWrapping="Wrap" Height="90" VerticalScrollBarVisibility="Auto" Background="#191E2D" Foreground="#CDEDE4" Padding="7" Text="O andamento aparece aqui. A primeira análise pode levar alguns minutos."/><WrapPanel Margin="0,12,0,15">
<Button Name="Menu" Background="#83E3CE" Foreground="#10131C" FontWeight="Bold">Abrir menu original  ↗</Button>
<Button Name="Refs">Referências</Button><Button Name="Saidas">Trabalhos</Button><Button Name="Ajuda">Guia</Button>
</WrapPanel>
<TextBlock Text="Trabalhos recentes" FontSize="19" FontWeight="SemiBold" Margin="0,0,0,10"/>
</StackPanel>
<TextBlock DockPanel.Dock="Bottom" Name="Rodape" Foreground="#B5BCD2" Margin="0,12,0,0"/>
<ListBox MinHeight="50" MaxHeight="180" Name="Lista" Background="#191E2D" Foreground="White" BorderThickness="0" Padding="8" FontSize="15" DisplayMemberPath="Nome"/>
</DockPanel></ScrollViewer></Window>
"@
$w=[Windows.Markup.XamlReader]::Load([Xml.XmlNodeReader]::new($x))
$lista=$w.FindName('Lista')
function AtualizarPainel {
 $cfg=Get-Content config.json -Raw -Encoding UTF8 | ConvertFrom-Json
 $ok=Test-Path instalado.ok
 $modelo=$cfg.modelo_diretor
 $status=$w.FindName('Status')
 $status.Foreground='#FFCA85'
 try {
  $dados=Invoke-RestMethod "$($cfg.url_ollama)/api/tags" -TimeoutSec 2
  if($dados.models.name -contains $modelo){
   $status.Text="Ollama online  •  $modelo instalado"
   $status.Foreground='#83E3CE'
  }else{$status.Text="Ollama online  •  falta $modelo"}
 }catch{$status.Text='Ollama indisponível. Abra o Ollama e clique em Atualizar.'}
 $w.FindName('Detalhes').Text=if($ok){'Instalação concluída. Escolha os áudios e descreva sua ideia.'}else{'Instalação pendente. Abra o menu original para instalar.'}
 $lista.Items.Clear()
 Get-ChildItem .\execucoes -Directory -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | ForEach-Object {
  $titulo=$_.Name
  try{$t=(Get-Content (Join-Path $_.FullName 'ficha.json') -Raw -Encoding UTF8 | ConvertFrom-Json).titulo;if($t){$titulo=$t}}catch{}
  [void]$lista.Items.Add([pscustomobject]@{Nome=$_.LastWriteTime.ToString('dd/MM/yyyy  HH:mm')+"     "+$titulo;Pasta=$_.FullName})
 }
 $w.FindName('Rodape').Text=if($lista.Items.Count){'Clique duas vezes em um trabalho para abrir a pasta.'}else{'Nenhum trabalho salvo. Clique em Atualizar após usar a Fábrica.'}
}
function AbrirPasta($nome){
 $p=Join-Path $raiz $nome
 if(!(Test-Path $p)){New-Item -ItemType Directory -Path $p | Out-Null}
 Invoke-Item -LiteralPath $p
}
$w.Height=[Math]::Min(860,[Windows.SystemParameters]::WorkArea.Height-20)
$w.FindName('Exemplo').Add_Click({
 $campo=$w.FindName('Ideia')
 if($campo.Text.Trim() -and [Windows.MessageBox]::Show('Substituir a ideia atual pelo exemplo?','Fábrica','YesNo') -ne 'Yes'){return}
 $campo.Text="Toada original de bumba meu boi do Maranhão em português. Depois de anos longe de São Luís, o cantador volta ao arraial e procura um antigo amor entre as fitas do boi. A saudade se mistura à alegria de dançar.`n`nVoz masculina expressiva em diálogo com coro misto, matracas, pandeirões, maracás e tambor-onça. Começo intimista, refrão coletivo, final de despedida ao amanhecer. Letra e melodia originais."
})
$caixa=$w.FindName('Escolhas')
$log=$w.FindName('Log')
$fase=$w.FindName('Fase')
$botao=$w.FindName('Continuar')
function CarregarAudios {
 $marcados=@($caixa.Children | Where-Object IsChecked | ForEach-Object Tag)
 $caixa.Children.Clear()
 Get-ChildItem -LiteralPath (Join-Path $raiz 'referencias') -File | Where-Object Extension -Match '^\.(wav|mp3|flac|ogg)$' | Sort-Object Name | ForEach-Object {
  $c=[Windows.Controls.CheckBox]::new()
  $c.Content=$_.Name
  $c.Foreground='White'
  $c.Tag=$_.FullName
  $c.IsChecked=($marcados -contains $_.FullName)
  $caixa.Children.Add($c) | Out-Null
 }
}
CarregarAudios
if($caixa.Children.Count -eq 1){$caixa.Children[0].IsChecked=$true}
$w.FindName('Atualizar').Add_Click({CarregarAudios})
$w.FindName('Importar').Add_Click({
 $d=[Microsoft.Win32.OpenFileDialog]::new()
 $d.Filter='Áudio|*.mp3;*.wav;*.ogg;*.flac'
 if($d.ShowDialog()){
  try{
   $dest=Join-Path (Join-Path $raiz 'referencias') $d.SafeFileName
   if($dest -ne $d.FileName){[IO.File]::Copy($d.FileName,$dest,$false)}
   CarregarAudios
   foreach($c in $caixa.Children){if($c.Tag -eq $dest){$c.IsChecked=$true}}
  }catch{$log.Text=$_.Exception.Message}
 }
})
$timer=[Windows.Threading.DispatcherTimer]::new()
$timer.Interval=[TimeSpan]::FromMilliseconds(850)
function AtualizarRegistro {
 $fim=$script:jobProcess.HasExited
 $linhas=@(Get-Content -LiteralPath $script:saida -Tail 35 -Encoding UTF8 -ErrorAction SilentlyContinue)
 $erros=@(Get-Content -LiteralPath $script:erroLog -Tail 6 -Encoding UTF8 -ErrorAction SilentlyContinue)
 $log.Text=($linhas+$erros) -join [Environment]::NewLine
 $log.ScrollToEnd()
 $fase.Text='Em andamento   '+((Get-Date)-$script:inicio).ToString('hh\:mm\:ss')
 if($fim){
  $timer.Stop()
  $botao.IsEnabled=$true
  $fase.Text=if(!($linhas -match '^(Concluído\.|Resultado parcial\.|Pedido validado\.)') -or ($erros -match '^ERRO:')){'Falha. Confira o registro abaixo.'}elseif($linhas -match 'Resultado parcial'){'Algumas versões falharam.'}else{'Finalizado'}
  AtualizarPainel
 }
}
$timer.Add_Tick({AtualizarRegistro})
$botao.Add_Click({
 try{
  $texto=$w.FindName('Ideia').Text.Trim()
  $v=[int]$w.FindName('Versoes').Text
  $s=[int]$w.FindName('Duracao').Text
  $refs=@($caixa.Children | Where-Object IsChecked | ForEach-Object Tag)
  if(!$texto -or $v -lt 1 -or $v -gt 50 -or $s -lt 10 -or $s -gt 600 -or $refs.Count -gt 5){throw 'Informe a ideia, 1 a 50 versões, 10 a 600 segundos e até 5 referências.'}
  $id=[guid]::NewGuid().ToString('N')
  $dir=Join-Path $raiz 'registros'
  [IO.Directory]::CreateDirectory($dir) | Out-Null
  $script:saida=Join-Path $dir "$id.log"
  $script:erroLog=Join-Path $dir "$id.err"
  @{ideia=$texto;versoes=$v;duracao=$s;refs=$refs} | ConvertTo-Json | Set-Content -Encoding UTF8 -LiteralPath (Join-Path $dir "$id.json")
  $argumentos="src/painel.js registros/$id.json"
  if($Teste){$argumentos+=' --validar'}
  $script:inicio=Get-Date
  $script:jobProcess=Start-Process -FilePath (Join-Path $raiz 'ferramentas\node\node.exe') -ArgumentList $argumentos -WorkingDirectory $raiz -PassThru -WindowStyle Hidden -RedirectStandardOutput $script:saida -RedirectStandardError $script:erroLog
  $botao.IsEnabled=$false
  $fase.Text='Iniciando...'
  $timer.Start()
 }catch{$log.Text=$_.Exception.Message}
})
$w.Add_Closing({param($sender,$ev) if($timer.IsEnabled){$ev.Cancel=$true;$fase.Text='Aguarde o término ou minimize esta janela.'}})

$lista.Add_MouseDoubleClick({if($lista.SelectedItem){Invoke-Item -LiteralPath $lista.SelectedItem.Pasta}})
$w.FindName('Atualizar').Add_Click({AtualizarPainel})
$w.FindName('Menu').Add_Click({Start-Process -FilePath (Join-Path $raiz 'ABRIR-FABRICA.bat') -WorkingDirectory $raiz})
$w.FindName('Refs').Add_Click({AbrirPasta 'referencias'})
$w.FindName('Saidas').Add_Click({AbrirPasta 'execucoes'})
$w.FindName('Ajuda').Add_Click({Invoke-Item -LiteralPath (Join-Path $raiz 'LEIA-ME.txt')})
AtualizarPainel
if($Teste){
 $w.FindName('Ideia').Text="Toada em São Luís`n`nSaudade no arraial"
 $botao.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
 if(!$script:jobProcess){throw $log.Text}
 $script:jobProcess.WaitForExit()
 AtualizarRegistro
 $fase.Text
 if(!$botao.IsEnabled -or $fase.Text -ne "Finalizado"){throw $log.Text}
 $timer.Stop()
 Get-Content -LiteralPath $script:saida,$script:erroLog -Encoding UTF8
 $w.Close()
}else{[void]$w.ShowDialog()}


