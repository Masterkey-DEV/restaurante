# Desactiva el inicio automático de RestoPro con Windows.

$startupFolder = [Environment]::GetFolderPath('Startup')
$shortcut = "$startupFolder\RestoPro.lnk"

if (Test-Path -LiteralPath $shortcut) {
    Remove-Item -LiteralPath $shortcut -Force
    Write-Host "Inicio automático desactivado."
} else {
    Write-Host "No había acceso directo de RestoPro en la carpeta de inicio."
}
