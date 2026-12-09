# Render SVG to ultra-high-resolution PNG using Inkscape from Microsoft Store
param(
    [int]$Size = 2048
)

$inkscapePath = "C:\Program Files\WindowsApps\25415Inkscape.Inkscape_1.4.40.0_x64__9waqn51p1ttv2\VFS\ProgramFilesX64\Inkscape\bin\inkscape.exe"
$svgPath = "WebApp\logo.svg"
$outputPath = "logo-hq.png"

Write-Host "Rendering SVG to ${Size}x${Size} PNG using Inkscape..." -ForegroundColor Cyan

if (-not (Test-Path $inkscapePath)) {
    Write-Host "ERROR: Inkscape not found at: $inkscapePath" -ForegroundColor Red
    exit 1
}

if (-not (Test-Path $svgPath)) {
    Write-Host "ERROR: SVG file not found at: $svgPath" -ForegroundColor Red
    exit 1
}

Write-Host "Inkscape: $inkscapePath" -ForegroundColor Gray
Write-Host "SVG: $svgPath" -ForegroundColor Gray
Write-Host "Output: $outputPath" -ForegroundColor Gray

# Run Inkscape
& $inkscapePath `
    --export-type=png `
    --export-filename=$outputPath `
    --export-width=$Size `
    --export-height=$Size `
    $svgPath

if (Test-Path $outputPath) {
    $img = [System.Drawing.Image]::FromFile((Resolve-Path $outputPath))
    $fileSize = [Math]::Round((Get-Item $outputPath).Length / 1KB, 2)

    Write-Host "`nSuccess! Created logo-hq.png" -ForegroundColor Green
    Write-Host "  Dimensions: $($img.Width)x$($img.Height)" -ForegroundColor Cyan
    Write-Host "  File size: $fileSize KB" -ForegroundColor Cyan

    $img.Dispose()

    # Copy to target locations
    Copy-Item $outputPath "WebApp\$outputPath" -Force
    Write-Host "  Copied to WebApp\" -ForegroundColor Green

    if (Test-Path "bin\Debug") {
        Copy-Item $outputPath "bin\Debug\$outputPath" -Force
        Copy-Item $outputPath "bin\Debug\WebApp\$outputPath" -Force -ErrorAction SilentlyContinue
        Write-Host "  Copied to bin\Debug\" -ForegroundColor Green
    }

    Write-Host "`nVector rendering complete! Logo will be crystal clear." -ForegroundColor Green
} else {
    Write-Host "`nERROR: Failed to create PNG file!" -ForegroundColor Red
    exit 1
}
