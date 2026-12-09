# Force rebuild icon cache and create perfect quality nexa.ico
param(
    [int]$MaxSize = 256  # Windows taskbar max is 256x256
)

Add-Type -AssemblyName System.Drawing

Write-Host "Creating ultra-sharp nexa.ico for Windows taskbar..." -ForegroundColor Cyan

# Use logo-hq.png if available, otherwise logo.png
$sourcePath = if (Test-Path "logo-hq.png") { "logo-hq.png" } else { "logo.png" }
$icoPath = "nexa.ico"

Write-Host "Source: $sourcePath" -ForegroundColor Gray
$sourceImage = [System.Drawing.Image]::FromFile((Resolve-Path $sourcePath))
Write-Host "Source resolution: $($sourceImage.Width)x$($sourceImage.Height)" -ForegroundColor Gray

# Windows taskbar uses these sizes (more sizes = sharper at all zoom levels)
$sizes = @(16, 20, 24, 32, 40, 48, 64, 96, 128, 256)
$bitmaps = @()

Write-Host "Creating $($sizes.Count) icon sizes for maximum sharpness..." -ForegroundColor Yellow

foreach ($size in $sizes) {
    Write-Host "  -> ${size}x${size}..." -ForegroundColor Gray
    $bitmap = New-Object System.Drawing.Bitmap($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)

    # Maximum quality settings
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver

    # Clear with transparent background
    $graphics.Clear([System.Drawing.Color]::Transparent)

    # Draw the logo
    $graphics.DrawImage($sourceImage, 0, 0, $size, $size)
    $graphics.Dispose()

    $bitmaps += $bitmap
}

$sourceImage.Dispose()

Write-Host "Writing ICO file with $($bitmaps.Count) embedded sizes..." -ForegroundColor Yellow

try {
    $fs = [System.IO.File]::Create($icoPath)
    $writer = [System.IO.BinaryWriter]::new($fs)

    # ICO header
    $writer.Write([UInt16]0)              # Reserved
    $writer.Write([UInt16]1)              # Type (1 = ICO)
    $writer.Write([UInt16]$bitmaps.Count) # Number of images

    # Calculate offset
    $offset = 6 + ($bitmaps.Count * 16)

    # Prepare PNG data for each size
    $imageDataList = @()
    foreach ($bmp in $bitmaps) {
        $ms = New-Object System.IO.MemoryStream
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $imageDataList += ,$ms.ToArray()
        $ms.Dispose()
    }

    # Write directory entries
    for ($i = 0; $i -lt $bitmaps.Count; $i++) {
        $bmp = $bitmaps[$i]
        $imageData = $imageDataList[$i]

        $width = if ($bmp.Width -eq 256) { [Byte]0 } else { [Byte]$bmp.Width }
        $height = if ($bmp.Height -eq 256) { [Byte]0 } else { [Byte]$bmp.Height }

        $writer.Write($width)
        $writer.Write($height)
        $writer.Write([Byte]0)                    # Color palette
        $writer.Write([Byte]0)                    # Reserved
        $writer.Write([UInt16]1)                  # Color planes
        $writer.Write([UInt16]32)                 # Bits per pixel (32-bit RGBA)
        $writer.Write([UInt32]$imageData.Length)
        $writer.Write([UInt32]$offset)

        $offset += $imageData.Length
    }

    # Write image data
    foreach ($imageData in $imageDataList) {
        $writer.Write($imageData)
    }

    $writer.Close()
    $fs.Close()

    Write-Host ""
    Write-Host "Successfully created nexa.ico!" -ForegroundColor Green
    Write-Host "  File size: $([Math]::Round((Get-Item $icoPath).Length / 1KB, 2)) KB" -ForegroundColor Cyan
    Write-Host "  Icon sizes: $($sizes -join ', ')" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Now clearing Windows icon cache..." -ForegroundColor Yellow

    # Clear Windows icon cache (requires admin, but we try anyway)
    try {
        Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
        Start-Sleep -Seconds 1

        $iconCachePath = "$env:LOCALAPPDATA\Microsoft\Windows\Explorer"
        if (Test-Path $iconCachePath) {
            Get-ChildItem $iconCachePath -Filter "iconcache*.db" -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
            Get-ChildItem $iconCachePath -Filter "thumbcache*.db" -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
            Write-Host "Icon cache cleared" -ForegroundColor Green
        }

        # Restart explorer
        Start-Process explorer
        Write-Host "Explorer restarted" -ForegroundColor Green
    } catch {
        Write-Host "Warning: Could not clear icon cache (need admin rights)" -ForegroundColor Yellow
    }

} catch {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
} finally {
    foreach ($bmp in $bitmaps) {
        $bmp.Dispose()
    }
}

Write-Host ""
Write-Host "Icon creation complete! Recompile Nexa.exe to apply." -ForegroundColor Cyan
