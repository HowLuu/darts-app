# Lokaler Webserver fuer die Darts-App mit Bordmitteln von Windows (PowerShell).
# Wird von start.bat benutzt, wenn Python nicht installiert ist.
# Aufruf: powershell -ExecutionPolicy Bypass -File tools\serve.ps1 [-Port 8080]

param(
  [int]$Port = 8080,
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

$mime = @{
  '.html'        = 'text/html; charset=utf-8'
  '.js'          = 'text/javascript; charset=utf-8'
  '.mjs'         = 'text/javascript; charset=utf-8'
  '.css'         = 'text/css; charset=utf-8'
  '.json'        = 'application/json; charset=utf-8'
  '.webmanifest' = 'application/manifest+json; charset=utf-8'
  '.svg'         = 'image/svg+xml'
  '.png'         = 'image/png'
  '.ico'         = 'image/x-icon'
  '.txt'         = 'text/plain; charset=utf-8'
  '.md'          = 'text/plain; charset=utf-8'
}

$listener = $null
for ($candidate = $Port; $candidate -lt ($Port + 10); $candidate++) {
  try {
    $l = New-Object System.Net.HttpListener
    $l.Prefixes.Add("http://localhost:$candidate/")
    $l.Start()
    $listener = $l
    $Port = $candidate
    break
  } catch {
    # Port belegt, naechsten versuchen
  }
}
if (-not $listener) {
  Write-Host "Kein freier Port zwischen $Port und $($Port + 9) gefunden."
  exit 1
}

$url = "http://localhost:$Port/"
Write-Host "Darts-App laeuft: $url"
Write-Host 'Beenden mit Strg+C oder durch Schliessen dieses Fensters.'
if (-not $NoBrowser) { Start-Process $url }

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $response = $context.Response
    try {
      $relative = [System.Uri]::UnescapeDataString($context.Request.Url.AbsolutePath).TrimStart('/')
      if ([string]::IsNullOrEmpty($relative)) { $relative = 'index.html' }
      $full = [System.IO.Path]::GetFullPath((Join-Path $root $relative))

      # Nur Dateien innerhalb des Projektordners ausliefern
      if (-not $full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
        $response.StatusCode = 404
        $bytes = [System.Text.Encoding]::UTF8.GetBytes('Nicht gefunden')
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
        $type = $mime[$ext]
        if (-not $type) { $type = 'application/octet-stream' }
        $response.ContentType = $type
        $response.Headers.Add('Cache-Control', 'no-cache')
        $bytes = [System.IO.File]::ReadAllBytes($full)
        $response.ContentLength64 = $bytes.Length
        $response.OutputStream.Write($bytes, 0, $bytes.Length)
      }
    } catch {
      $response.StatusCode = 500
    } finally {
      $response.Close()
    }
  }
} finally {
  $listener.Stop()
}
