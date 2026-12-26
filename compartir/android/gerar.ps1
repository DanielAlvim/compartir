# Compartir - creates the signing key (first time) and builds the APK and AAB
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path "$PSScriptRoot\..\..").Path; $base = Split-Path $repo
$cfgFile = "$PSScriptRoot\compartir.properties"
$cfg = @{}; Get-Content $cfgFile | Where-Object { $_ -match '^\w+=' } | ForEach-Object { $k, $v = $_ -split '=', 2; $cfg[$k] = $v.Trim() }
if (-not $cfg.host) { throw "Preenche primeiro 'host=' em $cfgFile" }
function Read-Secret($text) { [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR((Read-Host $text -AsSecureString))) }
$store = "$base\chaves\compartir-play.jks"
$keytool = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin\keytool.exe' } else { 'keytool' }
try {
  if (-not (Test-Path $store)) {
    Write-Host 'Vou criar a chave de assinatura. Escolhe uma palavra-passe nova (min. 8) e guarda-a bem.'
    $env:COMPARTIR_KEY_PASSWORD = Read-Secret 'Palavra-passe nova'
    if ($env:COMPARTIR_KEY_PASSWORD.Length -lt 8 -or $env:COMPARTIR_KEY_PASSWORD -cne (Read-Secret 'Repete')) { throw 'Muito curta ou diferente. Tenta de novo.' }
    New-Item -ItemType Directory -Force "$base\chaves" | Out-Null
    & $keytool -genkeypair -keystore $store -storepass:env COMPARTIR_KEY_PASSWORD -alias compartir -keyalg RSA -keysize 4096 -validity 10950 -dname 'CN=Compartir'
    if ($LASTEXITCODE) { throw 'Nao consegui criar a chave.' }
  } else { $env:COMPARTIR_KEY_PASSWORD = Read-Secret 'Palavra-passe da chave' }
  $env:COMPARTIR_KEYSTORE = $store
  $sha = (& $keytool -J'-Duser.language=en' -list -v -keystore $store -storepass:env COMPARTIR_KEY_PASSWORD -alias compartir | Select-String 'SHA256: ([0-9A-F:]{95})').Matches
  if (-not $sha) { throw 'Palavra-passe errada ou chave ilegivel.' }
  $prints = @($sha[0].Groups[1].Value); $prints += @("$($cfg.playSha256)".ToUpper() -split '[,;\s]+' | Where-Object { $_ })
  foreach ($p in $prints) { if ($p -notmatch '^([0-9A-F]{2}:){31}[0-9A-F]{2}$') { throw "Impressao SHA-256 invalida: $p" } }
  Push-Location $PSScriptRoot
  try { & .\gradlew.bat clean assembleRelease bundleRelease lintVitalRelease --console=plain; if ($LASTEXITCODE) { throw 'A compilacao falhou.' } } finally { Pop-Location }
} finally { $env:COMPARTIR_KEY_PASSWORD = $null; $env:COMPARTIR_KEYSTORE = $null }
# File with which the server confirms that the app belongs to it
$json = '[{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"' + $cfg.applicationId + '","sha256_cert_fingerprints":["' + ($prints -join '","') + '"]}}]'
New-Item -ItemType Directory -Force "$repo\pb_public\.well-known" | Out-Null
[IO.File]::WriteAllText("$repo\pb_public\.well-known\assetlinks.json", $json)
$out = "$base\app-android"; New-Item -ItemType Directory -Force $out | Out-Null
$name = "Compartir-$($cfg.versionName)-$($cfg.versionCode)"
Copy-Item "$PSScriptRoot\app\build\outputs\apk\release\app-release.apk" "$out\$name.apk"
Copy-Item "$PSScriptRoot\app\build\outputs\bundle\release\app-release.aab" "$out\$name.aab"
# The next upload needs a higher number
$t = [IO.File]::ReadAllText($cfgFile); [IO.File]::WriteAllText($cfgFile, ($t -replace '(?m)^versionCode=\d+', "versionCode=$([int]$cfg.versionCode + 1)"))
Write-Host "`nFeito: $out\$name.apk e .aab" -ForegroundColor Green
Write-Host 'Falta enviar pb_public\.well-known\assetlinks.json para o servidor, para ele reconhecer a app (ver GUIA.md).'
