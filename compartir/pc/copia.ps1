# Compartir - copies everything from Supabase to this PC (default) or puts a copy back (-Repor)
param([switch]$Repor, [string]$Base = (Split-Path (Resolve-Path "$PSScriptRoot\..\..").Path))
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = 'Tls12'
$tools = "$Base\ferramentas"; $copies = "$Base\copias"; $access = "$Base\chaves\supabase-copia.xml"
New-Item -ItemType Directory -Force $tools, $copies, "$Base\chaves" | Out-Null

# Official programs, checked against their known fingerprint
function Get-Tool($exe, $url, $sha) {
  $path = "$tools\$exe"; if (Test-Path $path) { return $path }
  Write-Host "A descarregar $exe (so da primeira vez) ..."
  $zip = "$tools\$exe.zip"; $ProgressPreference = 'SilentlyContinue'
  Invoke-WebRequest $url -OutFile $zip -UseBasicParsing
  if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $sha) { Remove-Item $zip; throw "O ficheiro $exe descarregado nao e o oficial. Nada foi instalado." }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $z = [IO.Compression.ZipFile]::OpenRead($zip)
  try { [IO.Compression.ZipFileExtensions]::ExtractToFile(($z.Entries | Where-Object { $_.Name -eq $exe } | Select-Object -First 1), $path) } finally { $z.Dispose() }
  Remove-Item $zip; $path
}
$litestream = Get-Tool 'litestream.exe' 'https://github.com/benbjohnson/litestream/releases/download/v0.5.21/litestream-0.5.21-windows-x86_64.zip' '4803cf1edda6fc1a1178a0108094ba729c4a689ed466864faf40bb0e9edd6c28'
$rclone = Get-Tool 'rclone.exe' 'https://github.com/rclone/rclone/releases/download/v1.76.1/rclone-v1.76.1-windows-amd64.zip' 'dd427474e0cdb8bf1461c742340c893f153ec7bede92e5c1c80659248ec1dfa8'

# Access: asked once, the secret is stored encrypted for this Windows user only
if (Test-Path $access) { $a = Import-Clixml $access; $new = $false } else {
  $new = $true
  Write-Host "`nPrimeira vez: preciso do acesso ao armazenamento do Supabase (Storage > S3 > New access key)."
  $a = @{ endpoint = (Read-Host 'Endpoint (https://...)').Trim(' "'); region = (Read-Host 'Region (Enter = eu-central-1)').Trim(' "'); id = (Read-Host 'Access key ID').Trim(' "'); secret = (Read-Host 'Secret access key (nao aparece enquanto colas)' -AsSecureString) }
  if (-not $a.region) { $a.region = 'eu-central-1' }
}
$secret = (New-Object Net.NetworkCredential('', $a.secret)).Password.Trim(' "')
$bucket = 'compartir'; $r = "sb:$bucket"
$vars = @{ RCLONE_CONFIG_SB_TYPE = 's3'; RCLONE_CONFIG_SB_PROVIDER = 'Other'; RCLONE_CONFIG_SB_FORCE_PATH_STYLE = 'true'; RCLONE_CONFIG_SB_NO_CHECK_BUCKET = 'true'
  RCLONE_CONFIG_SB_ENDPOINT = $a.endpoint; RCLONE_CONFIG_SB_REGION = $a.region; RCLONE_CONFIG_SB_ACCESS_KEY_ID = $a.id; RCLONE_CONFIG_SB_SECRET_ACCESS_KEY = $secret
  RCLONE_CONFIG = "$tools\sem-config.conf"; RCLONE_LOG_LEVEL = 'ERROR'; RCLONE_RETRIES = '3'; RCLONE_CONTIMEOUT = '15s'
  LITESTREAM_ACCESS_KEY_ID = $a.id; LITESTREAM_SECRET_ACCESS_KEY = $secret }
$tmp = "$copies\.a-trabalhar"

function Invoke-Rclone { & $rclone @args | Out-Host; if ($LASTEXITCODE) { throw "O acesso ao Supabase falhou (rclone $($args[0]))." } }
function Write-Config($db) {
  $yml = "dbs:`n  - path: '$db'`n    replica:`n      type: s3`n      bucket: $bucket`n      path: db`n      endpoint: '$($a.endpoint)'`n      region: '$($a.region)'`n      force-path-style: true`n"
  [IO.File]::WriteAllText("$tmp\litestream.yml", $yml); "$tmp\litestream.yml"
}
function Clear-Work { if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }; New-Item -ItemType Directory $tmp | Out-Null }
function Restore-Database($db) {
  & $litestream restore -config (Write-Config $db) -integrity-check full $db | Out-Host
  if ($LASTEXITCODE -or -not (Test-Path $db) -or (Get-Item $db).Length -eq 0) { throw 'A base de dados nao passou na verificacao.' }
}
function Get-Copies { @(Get-ChildItem $copies -Directory | Where-Object { $_.Name -match '^\d{4}-\d\d-\d\d_\d{6}$' } | Sort-Object Name) }

# attachments in their own bucket (compartir/render/anexos.sh)?
function Test-Direct { $l = & $rclone lsf "$r/lock"; if ($LASTEXITCODE) { throw 'O acesso ao Supabase falhou (lock).' }; @($l) -contains 'anexos' }

function Save-Copy {
  Clear-Work; $last = Get-Copies | Select-Object -Last 1
  Write-Host 'A copiar a base de dados ...'; New-Item -ItemType Directory "$tmp\copia\ficheiros" | Out-Null
  Restore-Database "$tmp\copia\data.db"
  Write-Host 'A copiar os ficheiros ...'
  # what the last copy already has is taken from there: only new files are downloaded
  if ($last) { Get-ChildItem "$($last.FullName)\ficheiros" -Force | Copy-Item -Destination "$tmp\copia\ficheiros" -Recurse -Force }
  if (Test-Direct) {
    Invoke-Rclone sync "$r/files" "$tmp\copia\ficheiros" '--exclude=/pinn_tiles/**' '--exclude=/storage/**'
    Invoke-Rclone sync "$r-anexos" "$tmp\copia\ficheiros\storage"
  } else { Invoke-Rclone sync "$r/files" "$tmp\copia\ficheiros" '--exclude=/pinn_tiles/**' --delete-excluded }
  $dest = "$copies\$(Get-Date -Format 'yyyy-MM-dd_HHmmss')"; Move-Item "$tmp\copia" $dest; $dest
}

function Send-Copy {
  $all = Get-Copies; if (-not $all) { throw 'Ainda nao ha nenhuma copia neste PC.' }
  Write-Host "`nCopias neste PC:"; for ($i = 0; $i -lt $all.Count; $i++) { Write-Host "  $($i + 1). $($all[$i].Name)" }
  $n = Read-Host "Qual queres repor? (Enter = a mais recente, $($all.Count))"; if (-not $n) { $n = $all.Count }
  if ($n -notmatch '^\d+$' -or [int]$n -lt 1 -or [int]$n -gt $all.Count) { throw 'Numero invalido.' }
  $c = $all[[int]$n - 1].FullName
  # Two writers would damage the data: the server must be off
  $cfg = "$PSScriptRoot\..\android\compartir.properties"
  $server = if (Test-Path $cfg) { (Select-String '^host=(\S+)' $cfg | Select-Object -First 1).Matches.Groups[1].Value }
  if ($server) { $on = $false; try { $on = (Invoke-WebRequest "https://$server/api/health" -UseBasicParsing -TimeoutSec 90).StatusCode -eq 200 } catch { }
    if ($on) { throw 'O servidor esta ligado. No Render: Settings > Suspend Web Service. Depois volta a correr isto.' } }
  Write-Host "`nVou substituir os dados atuais do Compartir pela copia $(Split-Path $c -Leaf)."
  Write-Host 'Os dados atuais nao sao apagados: ficam no Supabase numa pasta "antes-...".'
  if ((Read-Host 'O servico no Render esta suspenso? Escreve REPOR para continuar') -cne 'REPOR') { throw 'Cancelado. Nada foi alterado.' }
  Clear-Work; Copy-Item "$c\data.db" "$tmp\data.db"
  $old = "$r/antes-$(Get-Date -Format 'yyyy-MM-dd_HHmmss')"
  Write-Host 'A guardar primeiro os dados atuais ...'
  foreach ($d in 'db', 'files') { if (& $rclone lsf "$r/$d" --max-depth 1) { Invoke-Rclone copy "$r/$d" "$old/$d" } }
  $direct = Test-Direct
  if ($direct) { Invoke-Rclone sync "$r-anexos" "$old/files/storage" }
  $script:saved = $old
  if (& $rclone lsf "$r/db" --max-depth 1) { Invoke-Rclone delete "$r/db" }
  Write-Host 'A enviar a base de dados ...'
  & $litestream replicate -config (Write-Config "$tmp\data.db") -once -force-snapshot | Out-Host; if ($LASTEXITCODE) { throw 'O envio falhou.' }
  Write-Host 'A enviar os ficheiros ...'; Invoke-Rclone sync "$c\ficheiros" "$r/files"
  Write-Host 'A confirmar ...'; Clear-Work; Restore-Database "$tmp\data.db"
  if ((Get-Item "$tmp\data.db").Length -ne (Get-Item "$c\data.db").Length) { throw 'A base de dados enviada nao e igual a copia.' }
  Invoke-Rclone check "$c\ficheiros" "$r/files" --one-way
  # the next start moves the attachments of this copy to their own bucket again
  if ($direct) { Invoke-Rclone deletefile "$r/lock/anexos" }
  # the server may start right away and must never start empty
  [IO.File]::WriteAllText("$tmp\marca", 'reposto'); foreach ($m in 'owner', 'released', 'initialized') { Invoke-Rclone copyto "$tmp\marca" "$r/lock/$m" }
}

try {
  foreach ($k in $vars.Keys) { Set-Item "env:$k" $vars[$k] }
  & $rclone lsf $r --max-depth 1 | Out-Null; if ($LASTEXITCODE) { throw 'Sem acesso ao Supabase. Confirma os valores que colaste.' }
  if ($new) { $a | Export-Clixml $access }
  if ($Repor) { Send-Copy; Write-Host "`nReposto. No Render: Settings > Resume Web Service." -ForegroundColor Green }
  else {
    $dest = Save-Copy; $f = @(Get-ChildItem "$dest\ficheiros" -Recurse -File -Force)
    Write-Host "`nFeito e verificado: $dest" -ForegroundColor Green
    Write-Host ("Base de dados: {0:N1} MB. Ficheiros: {1} ({2:N1} MB)." -f ((Get-Item "$dest\data.db").Length / 1MB), $f.Count, (($f | Measure-Object Length -Sum).Sum / 1MB))
  }
} catch { Write-Host "`nNAO FICOU FEITO: $($_.Exception.Message)" -ForegroundColor Red; $failed = $true
  if ($saved) { Write-Host "Nao ligues o servidor. Os dados anteriores estao guardados em $($saved -replace '^sb:'). Tenta outra vez." -ForegroundColor Red } }
finally { foreach ($k in $vars.Keys) { Remove-Item "env:$k" -ErrorAction SilentlyContinue }; if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force } }
if ($failed) { exit 1 }
