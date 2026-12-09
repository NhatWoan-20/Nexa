# Upscale logo.png to 512x512 with maximum quality (preserving colors and structure)
Add-Type -AssemblyName System.Drawing

$originalPath = "logo.png"
$outputPath = "logo-hq.png"
$targetSize = 512

Write-Host "Upscaling logo.png from 172x168 to ${targetSize}x${targetSize}..." -ForegroundColor Cyan

# Load original image
$original = [System.Drawing.Image]::FromFile((Resolve-Path $originalPath))

Write-Host "Original size: $($original.Width)x$($original.Height)" -ForegroundColor Gray

# Calculate dimensions to maintain aspect ratio
$aspectRatio = $original.Width / $original.Height
if ($aspectRatio -gt 1) {
    $newWidth = $targetSize
    $newHeight = [int]($targetSize / $aspectRatio)
} else {
    $newHeight = $targetSize
    $newWidth = [int]($targetSize * $aspectRatio)
}

# Create new bitmap with target size
$upscaled = New-Object System.Drawing.Bitmap($targetSize, $targetSize)
$graphics = [System.Drawing.Graphics]::FromImage($upscaled)

# Maximum quality settings for upscaling
$graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
$graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy

# Clear with transparent background (preserve original transparency)
$graphics.Clear([System.Drawing.Color]::Transparent)

# Calculate position to center the image
$x = ($targetSize - $newWidth) / 2
$y = ($targetSize - $newHeight) / 2

# Draw upscaled image
$graphics.DrawImage($original, $x, $y, $newWidth, $newHeight)

# Save as PNG with maximum quality
$upscaled.Save($outputPath, [System.Drawing.Imaging.ImageFormat]::Png)

Write-Host "Successfully created $outputPath (${targetSize}x${targetSize})" -ForegroundColor Green
Write-Host "File size: $([Math]::Round((Get-Item $outputPath).Length / 1KB, 2)) KB" -ForegroundColor Cyan

# Copy to WebApp directory
Copy-Item $outputPath "WebApp\$outputPath" -Force
Write-Host "Copied to WebApp\$outputPath" -ForegroundColor Green

# Copy to bin/Debug for immediate use
if (Test-Path "bin\Debug") {
    Copy-Item $outputPath "bin\Debug\$outputPath" -Force
    Copy-Item $outputPath "bin\Debug\WebApp\$outputPath" -Force -ErrorAction SilentlyContinue
    Write-Host "Copied to bin\Debug\" -ForegroundColor Green
}

# Cleanup
$graphics.Dispose()
$upscaled.Dispose()
$original.Dispose()

Write-Host "`nUpscaling complete! Logo colors and structure preserved." -ForegroundColor Green
