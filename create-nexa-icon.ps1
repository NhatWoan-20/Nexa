# Create nexa.ico with all sizes properly embedded for Windows taskbar
Add-Type -AssemblyName System.Drawing

$pngPath = if (Test-Path "logo-hq.png") { "logo-hq.png" } else { "logo.png" }
$icoPath = "nexa.ico"

Write-Host "Loading $pngPath..." -ForegroundColor Cyan
$originalImage = [System.Drawing.Image]::FromFile((Resolve-Path $pngPath))
Write-Host "  Source resolution: $($originalImage.Width)x$($originalImage.Height)" -ForegroundColor Gray

# Create all required sizes for Windows (16, 32, 48, 64, 256)
$sizes = @(16, 32, 48, 64, 256)
$bitmaps = @()

Write-Host "Creating icon sizes: $($sizes -join ', ')..." -ForegroundColor Yellow

foreach ($size in $sizes) {
    Write-Host "  - Creating ${size}x${size}..." -ForegroundColor Gray
    $bitmap = New-Object System.Drawing.Bitmap($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)

    # High quality rendering
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

    # Draw the logo
    $graphics.DrawImage($originalImage, 0, 0, $size, $size)
    $graphics.Dispose()

    $bitmaps += $bitmap
}

Write-Host "Writing ICO file..." -ForegroundColor Yellow

try {
    $fs = [System.IO.File]::Create($icoPath)
    $writer = [System.IO.BinaryWriter]::new($fs)

    # ICO header
    $writer.Write([UInt16]0)              # Reserved (must be 0)
    $writer.Write([UInt16]1)              # Type (1 = ICO)
    $writer.Write([UInt16]$bitmaps.Count) # Number of images

    # Calculate offset for first image data (after all directory entries)
    $offset = 6 + ($bitmaps.Count * 16)

    # Prepare all PNG data first
    $imageDataList = @()
    foreach ($bmp in $bitmaps) {
        $ms = New-Object System.IO.MemoryStream
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $imageDataList += ,$ms.ToArray()
        $ms.Dispose()
    }

    # Write ICONDIRENTRY for each image
    for ($i = 0; $i -lt $bitmaps.Count; $i++) {
        $bmp = $bitmaps[$i]
        $imageData = $imageDataList[$i]

        # Width and Height (0 means 256)
        $width = if ($bmp.Width -eq 256) { [Byte]0 } else { [Byte]$bmp.Width }
        $height = if ($bmp.Height -eq 256) { [Byte]0 } else { [Byte]$bmp.Height }

        $writer.Write($width)                     # Width
        $writer.Write($height)                    # Height
        $writer.Write([Byte]0)                    # Color palette (0 = no palette)
        $writer.Write([Byte]0)                    # Reserved
        $writer.Write([UInt16]1)                  # Color planes
        $writer.Write([UInt16]32)                 # Bits per pixel
        $writer.Write([UInt32]$imageData.Length)  # Size of image data
        $writer.Write([UInt32]$offset)            # Offset to image data

        $offset += $imageData.Length
    }

    # Write all image data
    foreach ($imageData in $imageDataList) {
        $writer.Write($imageData)
    }

    $writer.Close()
    $fs.Close()

    Write-Host "Successfully created nexa.ico!" -ForegroundColor Green
    Write-Host "  File size: $([Math]::Round((Get-Item $icoPath).Length / 1KB, 2)) KB" -ForegroundColor Cyan
    Write-Host "  Icon sizes: $($sizes -join ', ')" -ForegroundColor Cyan

} catch {
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
} finally {
    # Clean up
    foreach ($bmp in $bitmaps) {
        $bmp.Dispose()
    }
    $originalImage.Dispose()
}
