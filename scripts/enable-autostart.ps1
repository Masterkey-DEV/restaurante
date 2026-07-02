# Activa el inicio automático de RestoPro con Windows.
# Ejecutar como usuario normal (no como administrador) en la PC de caja después de instalar RestoPro.

$startupFolder = [Environment]::GetFolderPath('Startup')

$possiblePaths = @(
    "$env:ProgramFiles\RestoPro\RestoPro.exe",
    "$env:ProgramFiles(x86)\RestoPro\RestoPro.exe",
    "$env:LocalAppData\Programs\RestoPro\RestoPro.exe",
    "$env:LocalAppData\RestoPro\RestoPro.exe"
)

$exePath = $possiblePaths | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

if (-not $exePath) {
    Write-Error "No se encontró RestoPro.exe. Instalá la app primero o pasá la ruta manualmente."
    exit 1
}

$WshShell = New-Object -ComObject WScript.Shell
$shortcut = $WshShell.CreateShortcut("$startupFolder\RestoPro.lnk")
$shortcut.TargetPath = $exePath
$shortcut.WorkingDirectory = "C:\RestoProData"
$shortcut.IconLocation = "$exePath,0"
$shortcut.Save()

Write-Host "RestoPro se iniciará automáticamente con Windows desde: $exePath"
