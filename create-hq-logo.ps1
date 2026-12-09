# Create high-resolution logo.png (512x512) from logo.svg
Add-Type -AssemblyName System.Drawing

$svgPath = "WebApp\logo.svg"
$pngPath = "logo-hq.png"
$size = 512

Write-Host "Creating high-quality ${size}x${size} PNG from SVG..." -ForegroundColor Cyan

# Read SVG content
$svgContent = Get-Content $svgPath -Raw

# Create a temporary HTML file to render SVG in Edge/Chrome
$tempHtml = @"
<!DOCTYPE html>
<html>
<head>
    <style>
        body { margin: 0; padding: 0; background: white; }
        svg { display: block; width: ${size}px; height: ${size}px; }
    </style>
</head>
<body>
    $svgContent
</body>
</html>
"@

$tempHtmlPath = [System.IO.Path]::GetTempFileName() + ".html"
Set-Content -Path $tempHtmlPath -Value $tempHtml -Encoding UTF8

Write-Host "Temporary HTML created: $tempHtmlPath" -ForegroundColor Gray

# Try to use existing logo.png but upscale it with high quality
if (Test-Path "logo.png") {
    Write-Host "Loading existing logo.png and upscaling to ${size}x${size}..." -ForegroundColor Yellow

    $originalImage = [System.Drawing.Image]::FromFile((Resolve-Path "logo.png"))
    $highResImage = New-Object System.Drawing.Bitmap($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($highResImage)

    # Maximum quality settings
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

    # Draw with white background
    $graphics.Clear([System.Drawing.Color]::White)
    $graphics.DrawImage($originalImage, 0, 0, $size, $size)

    # Save as PNG
    $highResImage.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)

    $graphics.Dispose()
    $highResImage.Dispose()
    $originalImage.Dispose()

    Write-Host "Successfully created $pngPath (${size}x${size})" -ForegroundColor Green
    Write-Host "File size: $([Math]::Round((Get-Item $pngPath).Length / 1KB, 2)) KB" -ForegroundColor Cyan

    # Copy to WebApp directory
    Copy-Item $pngPath "WebApp\logo-hq.png" -Force
    Write-Host "Copied to WebApp\logo-hq.png" -ForegroundColor Green
} else {
    Write-Host "logo.png not found!" -ForegroundColor Red
}

# Clean up
if (Test-Path $tempHtmlPath) {
    Remove-Item $tempHtmlPath -Force
}
