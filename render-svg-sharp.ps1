# Render SVG to ultra-high-resolution PNG using Inkscape or fallback to sharp upscale
param(
    [int]$Size = 2048
)

Add-Type -AssemblyName System.Drawing

$svgPath = "WebApp\logo.svg"
$outputPath = "logo-hq.png"

Write-Host "Target: ${Size}x${Size} PNG from SVG..." -ForegroundColor Cyan

# Method 1: Try Inkscape (best quality SVG renderer)
# Check Microsoft Store installation first
$inkscapePaths = @(
    "C:\Program Files\WindowsApps\25415Inkscape.Inkscape_1.4.40.0_x64__9waqn51p1ttv2\VFS\ProgramFilesX64\Inkscape\bin\inkscape.exe",
    "C:\Program Files\Inkscape\bin\inkscape.exe"
)

$inkscape = $null
foreach ($path in $inkscapePaths) {
    if (Test-Path $path) {
        $inkscape = $path
        break
    }
}

if ($inkscape) {
    Write-Host "Using Inkscape for perfect vector rendering..." -ForegroundColor Green
    & $inkscape `
        --export-type=png `
        --export-filename="$outputPath" `
        --export-width=$Size `
        --export-height=$Size `
        "$svgPath"

    if (Test-Path $outputPath) {
        $fileSize = [Math]::Round((Get-Item $outputPath).Length / 1KB, 2)
        Write-Host "Inkscape rendered: $outputPath (${Size}x${Size}, $fileSize KB)" -ForegroundColor Green
    }
} else {
    Write-Host "Inkscape not found, using sharp upscale method..." -ForegroundColor Yellow

    # Method 2: Super-sharp upscale of existing logo.png
    # Use NearestNeighbor first to preserve hard edges, then smooth
    $original = [System.Drawing.Image]::FromFile((Resolve-Path "logo.png"))

    # First pass: 4x upscale with NearestNeighbor to preserve edges
    $intermediate = New-Object System.Drawing.Bitmap(($original.Width * 4), ($original.Height * 4))
    $g1 = [System.Drawing.Graphics]::FromImage($intermediate)
    $g1.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
    $g1.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
    $g1.DrawImage($original, 0, 0, $intermediate.Width, $intermediate.Height)
    $g1.Dispose()

    # Second pass: Scale to target size with HighQualityBicubic
    $upscaled = New-Object System.Drawing.Bitmap($Size, $Size)
    $graphics = [System.Drawing.Graphics]::FromImage($upscaled)

    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
    $graphics.Clear([System.Drawing.Color]::Transparent)

    # Calculate centered position
    $aspectRatio = $intermediate.Width / $intermediate.Height
    if ($aspectRatio -gt 1) {
        $newWidth = $Size
        $newHeight = [int]($Size / $aspectRatio)
    } else {
        $newHeight = $Size
        $newWidth = [int]($Size * $aspectRatio)
    }
    $x = ($Size - $newWidth) / 2
    $y = ($Size - $newHeight) / 2

    $graphics.DrawImage($intermediate, $x, $y, $newWidth, $newHeight)
    $upscaled.Save($outputPath, [System.Drawing.Imaging.ImageFormat]::Png)

    $graphics.Dispose()
    $upscaled.Dispose()
    $intermediate.Dispose()
    $original.Dispose()

    $fileSize = [Math]::Round((Get-Item $outputPath).Length / 1KB, 2)
    Write-Host "Sharp upscale complete: $outputPath (${Size}x${Size}, $fileSize KB)" -ForegroundColor Green
}

if (Test-Path $outputPath) {
    # Verify actual dimensions
    $img = [System.Drawing.Image]::FromFile((Resolve-Path $outputPath))
    Write-Host "Actual dimensions: $($img.Width)x$($img.Height)" -ForegroundColor Cyan
    $img.Dispose()

    # Copy to target locations
    Copy-Item $outputPath "WebApp\$outputPath" -Force
    Write-Host "Copied to WebApp\" -ForegroundColor Green

    if (Test-Path "bin\Debug") {
        Copy-Item $outputPath "bin\Debug\$outputPath" -Force
        Copy-Item $outputPath "bin\Debug\WebApp\$outputPath" -Force -ErrorAction SilentlyContinue
        Write-Host "Copied to bin\Debug\" -ForegroundColor Green
    }

    Write-Host "`nLogo rendering complete!" -ForegroundColor Green
} else {
    Write-Host "Failed to create high-resolution logo!" -ForegroundColor Red
    exit 1
}
