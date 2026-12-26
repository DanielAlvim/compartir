# Compartir - talks to the server. Acao: enviar | configurar | copia
param([Parameter(Mandatory)][ValidateSet('enviar','configurar','copia')][string]$Acao)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path "$PSScriptRoot\..\..").Path
$base = Split-Path $repo
$cfgFile = "$base\chaves\servidor.json"
function Test-Exit($what) { if ($LASTEXITCODE -ne 0) { throw "$what falhou (codigo $LASTEXITCODE)." } }
if (Test-Path $cfgFile) { $c = Get-Content $cfgFile -Raw | ConvertFrom-Json }
else {
  $ip = (Read-Host 'Endereco IP publico do servidor').Trim()
  $key = (Read-Host 'Caminho da chave privada SSH descarregada da Oracle').Trim().Trim('"')
  if ($ip -notmatch '^\d{1,3}(\.\d{1,3}){3}$') { throw 'O endereco IP nao parece valido.' }
  if (-not (Test-Path $key)) { throw "Nao encontro a chave: $key" }
  New-Item -ItemType Directory -Force "$base\chaves" | Out-Null
  $c = [pscustomobject]@{ ip = $ip; key = $key }
  $c | ConvertTo-Json | Out-File $cfgFile -Encoding utf8
}
$to = "ubuntu@$($c.ip)"
switch ($Acao) {
  'enviar' {
    $v = (Get-Content "$repo\src\version.txt" -Raw).Trim(); $pkg = "$env:TEMP\compartir-pacote.tar.gz"
    if (git -C $repo status --porcelain) { Write-Host 'Aviso: ha alteracoes por guardar no git; so segue a ultima versao guardada.' -ForegroundColor Yellow }
    $extra = @(); $al = "$repo\pb_public\.well-known\assetlinks.json"
    if (Test-Path $al) { $extra = "--prefix=pinn-$v/pb_public/.well-known/", "--add-file=$al" }
    git -C $repo archive --format=tar.gz -o $pkg @extra "--prefix=pinn-$v/" HEAD; Test-Exit 'Criar o pacote'
    scp -i $c.key $pkg "$PSScriptRoot\instalar.sh" "${to}:/tmp/"; Test-Exit 'Enviar'
    ssh -t -i $c.key $to 'sudo sh /tmp/instalar.sh /tmp/compartir-pacote.tar.gz'; Test-Exit 'Instalar'
  }
  'configurar' {
    Write-Host 'Deixa esta janela aberta e abre http://localhost:8095 no navegador. Fecha-a quando acabares.'
    ssh -N -o ExitOnForwardFailure=yes -L 8095:127.0.0.1:8090 -i $c.key $to; Test-Exit 'Ligar'
  }
  'copia' {
    New-Item -ItemType Directory -Force "$base\copias" | Out-Null
    $f = ssh -i $c.key $to "sudo sh -c 'ls -t /opt/compartir/backups/*.tar.gz | head -1'"; Test-Exit 'Procurar a copia'
    if (-not $f) { throw 'Ainda nao ha copias no servidor.' }
    ssh -i $c.key $to "sudo install -m 600 -o ubuntu '$f' /tmp/copia.tar.gz"; Test-Exit 'Preparar a copia'
    $out = "$base\copias\" + ($f.Trim() -split '/')[-1]
    scp -i $c.key "${to}:/tmp/copia.tar.gz" $out; Test-Exit 'Descarregar a copia'
    ssh -i $c.key $to 'rm -f /tmp/copia.tar.gz'
    tar -tzf $out > $null; Test-Exit 'Verificar a copia'
    Write-Host "Copia guardada e legivel: $out"
  }
}
