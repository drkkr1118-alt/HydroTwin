# HydroTwin — Sıfır Kurulumlu Windows Yerel Web & ESP32 API Sunucusu
# PowerShell 5.1 / 7+ uyumlu — Node.js veya Python gerektirmez!
param(
    [int]$Port = 8080,
    [string]$ApiKey = "",
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$DataDir = Join-Path $RootDir "data"
if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir | Out-Null }
$CsvPath = Join-Path $DataDir "sensor_log.csv"
if (-not (Test-Path $CsvPath)) {
    "timestamp,source,ph,ec,waterTemp,airTemp,humidity,ppfd,co2,do,waterLevel,flowRate,pumpOn" | Out-File -FilePath $CsvPath -Encoding utf8
}

$Latest = $null
$History = New-Object System.Collections.ArrayList

# Yerel IP adresini bul
$LocalIP = "localhost"
try {
    $ipObj = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } |
        Select-Object -First 1
    if ($ipObj) { $LocalIP = $ipObj.IPAddress }
} catch {}

$Listener = New-Object System.Net.HttpListener
$Prefix = "http://localhost:$Port/"
$WildcardPrefix = "http://+:$Port/"
$BoundUrl = $Prefix

# Önce ağdan (ESP32 Wi-Fi) erişim için wildcard dene; yetki yoksa localhost kullan
try {
    $Listener.Prefixes.Add($WildcardPrefix)
    $Listener.Start()
    $BoundUrl = "http://${LocalIP}:$Port/"
} catch {
    try { $Listener.Close() } catch {}
    $Listener = New-Object System.Net.HttpListener
    $Listener.Prefixes.Add($Prefix)
    $Listener.Start()
    $BoundUrl = $Prefix
    Write-Host "[BILGI] Yonetici izni olmadigi icin yalnizca localhost dinleniyor." -ForegroundColor Yellow
    Write-Host "        ESP32'den Wi-Fi ile erismek icin baslat.bat'i Yonetici Olarak Calistirabilirsiniz." -ForegroundColor Yellow
}

Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  HydroTwin Dijital Ikiz & ESP32 API Sunucusu CALISIYOR" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  Site Adresi     : http://localhost:$Port/"
Write-Host "  Telefon (Wi-Fi) : $BoundUrl" -ForegroundColor Yellow
Write-Host "  ESP32 POST URL  : ${BoundUrl}api/sensor"
Write-Host "  Son Veri GET    : ${BoundUrl}api/latest"
Write-Host "  Gecmis GET      : ${BoundUrl}api/history"
Write-Host "  CSV Disa Aktar  : ${BoundUrl}api/export.csv"
if ($ApiKey) { Write-Host "  API Anahtari    : $ApiKey (X-API-Key header)" }
Write-Host "  Durdurmak icin  : Ctrl + C"
Write-Host "==========================================================" -ForegroundColor Green
if ($BoundUrl -like "http://localhost:*") {
    Write-Host "  [IPUCU] Telefon veya ESP32'den erismek icin baslat.bat'a sag tiklayip" -ForegroundColor DarkYellow
    Write-Host "          'Yonetici olarak calistir' secin (Port $Port guvenlik duvarinda acik olmali)." -ForegroundColor DarkYellow
}

if (-not $NoBrowser) {
    Start-Process "http://localhost:$Port/"
}

$MimeTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
    ".json" = "application/json; charset=utf-8"
    ".svg"  = "image/svg+xml"
    ".png"  = "image/png"
    ".jpg"  = "image/jpeg"
    ".ino"  = "text/plain; charset=utf-8"
    ".csv"  = "text/csv; charset=utf-8"
    ".md"   = "text/markdown; charset=utf-8"
}

function Send-Response($Resp, [int]$Status, [string]$Body, [string]$ContentType = "application/json; charset=utf-8") {
    $Resp.StatusCode = $Status
    $Resp.ContentType = $ContentType
    $Resp.AddHeader("Access-Control-Allow-Origin", "*")
    $Resp.AddHeader("Access-Control-Allow-Headers", "Content-Type, X-API-Key")
    $Resp.AddHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
    $Bytes = [System.Text.Encoding]::UTF8.GetBytes($Body)
    $Resp.ContentLength64 = $Bytes.Length
    $Resp.OutputStream.Write($Bytes, 0, $Bytes.Length)
    $Resp.Close()
}

try {
    while ($Listener.IsListening) {
        $Ctx = $Listener.GetContext()
        $Req = $Ctx.Request
        $Resp = $Ctx.Response
        $Path = $Req.Url.AbsolutePath

        if ($Req.HttpMethod -eq "OPTIONS") {
            Send-Response $Resp 204 "" "text/plain"
            continue
        }

        # API Anahtarı kontrolü (opsiyonel)
        if ($ApiKey -and $Path.StartsWith("/api/")) {
            $Provided = $Req.Headers["X-API-Key"]
            if (-not $Provided) { $Provided = $Req.QueryString["key"] }
            if ($Provided -ne $ApiKey) {
                Send-Response $Resp 401 '{"ok":false,"error":"Gecersiz API anahtari"}'
                continue
            }
        }

        if ($Path -eq "/api/sensor" -and $Req.HttpMethod -eq "POST") {
            try {
                $Reader = New-Object System.IO.StreamReader($Req.InputStream, [System.Text.Encoding]::UTF8)
                $Raw = $Reader.ReadToEnd()
                $Reader.Close()
                $Obj = $Raw | ConvertFrom-Json
                if (-not $Obj) { throw "Bos JSON" }

                $Ts = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                $Entry = [ordered]@{
                    timestamp  = $Ts
                    source     = if ($Obj.source) { [string]$Obj.source } else { "esp32-wifi" }
                    ph         = $Obj.ph
                    ec         = $Obj.ec
                    tds        = $Obj.tds
                    waterTemp  = if ($null -ne $Obj.waterTemp) { $Obj.waterTemp } else { $Obj.suSicaklik }
                    airTemp    = if ($null -ne $Obj.airTemp) { $Obj.airTemp } else { $Obj.temp }
                    humidity   = if ($null -ne $Obj.humidity) { $Obj.humidity } else { $Obj.hum }
                    ppfd       = $Obj.ppfd
                    lux        = $Obj.lux
                    co2        = $Obj.co2
                    do         = $Obj.do
                    waterLevel = if ($null -ne $Obj.waterLevel) { $Obj.waterLevel } else { $Obj.level }
                    flowRate   = $Obj.flowRate
                    pumpOn     = if ($null -ne $Obj.pumpOn) { [bool]$Obj.pumpOn } else { $true }
                }

                $Latest = $Entry
                [void]$History.Add($Entry)
                if ($History.Count -gt 500) { $History.RemoveAt(0) }

                $CsvLine = "$Ts,$($Entry.source),$($Entry.ph),$($Entry.ec),$($Entry.waterTemp),$($Entry.airTemp),$($Entry.humidity),$($Entry.ppfd),$($Entry.co2),$($Entry.do),$($Entry.waterLevel),$($Entry.flowRate),$($Entry.pumpOn)"
                Add-Content -Path $CsvPath -Value $CsvLine -Encoding utf8

                Write-Host "[$(Get-Date -Format 'HH:mm:ss')] ESP32 Paket Alindi -> pH:$($Entry.ph) EC:$($Entry.ec) Su:$($Entry.waterTemp)C" -ForegroundColor Cyan
                Send-Response $Resp 200 '{"ok":true,"status":"received"}'
            } catch {
                Send-Response $Resp 400 ('{"ok":false,"error":"' + $_.Exception.Message.Replace('"', "'") + '"}')
            }
            continue
        }

        if ($Path -eq "/api/latest" -and $Req.HttpMethod -eq "GET") {
            if ($null -eq $Latest) {
                Send-Response $Resp 200 '{"ok":true,"data":null}'
            } else {
                $Json = ([ordered]@{ ok = $true; data = $Latest }) | ConvertTo-Json -Depth 4 -Compress
                Send-Response $Resp 200 $Json
            }
            continue
        }

        if ($Path -eq "/api/history" -and $Req.HttpMethod -eq "GET") {
            $Json = ([ordered]@{ ok = $true; count = $History.Count; data = @($History.ToArray()) }) | ConvertTo-Json -Depth 4 -Compress
            Send-Response $Resp 200 $Json
            continue
        }

        if ($Path -eq "/api/export.csv" -and $Req.HttpMethod -eq "GET") {
            $CsvText = Get-Content -Path $CsvPath -Raw -Encoding utf8
            Send-Response $Resp 200 $CsvText "text/csv; charset=utf-8"
            continue
        }

        if ($Path -eq "/api/health" -and $Req.HttpMethod -eq "GET") {
            Send-Response $Resp 200 ('{"ok":true,"service":"HydroTwin","packets":' + $History.Count + '}')
            continue
        }

        # Statik dosya sunumu
        $RelPath = if ($Path -eq "/") { "index.html" } else { $Path.TrimStart("/").Replace("/", [System.IO.Path]::DirectorySeparatorChar) }
        $FullPath = [System.IO.Path]::GetFullPath((Join-Path $RootDir $RelPath))

        if (-not $FullPath.StartsWith($RootDir) -or -not (Test-Path $FullPath -PathType Leaf)) {
            Send-Response $Resp 404 '{"ok":false,"error":"Dosya bulunamadi"}'
            continue
        }

        $Ext = [System.IO.Path]::GetExtension($FullPath).ToLower()
        $ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
        $FileBytes = [System.IO.File]::ReadAllBytes($FullPath)
        $Resp.StatusCode = 200
        $Resp.ContentType = $ContentType
        $Resp.AddHeader("Access-Control-Allow-Origin", "*")
        $Resp.ContentLength64 = $FileBytes.Length
        $Resp.OutputStream.Write($FileBytes, 0, $FileBytes.Length)
        $Resp.Close()
    }
} finally {
    if ($Listener -and $Listener.IsListening) { $Listener.Stop() }
    $Listener.Close()
}
