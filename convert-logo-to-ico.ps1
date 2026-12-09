# Script convert logo.png to nexa.ico with multiple sizes
Add-Type -AssemblyName System.Drawing

$pngPath = "logo.png"
$icoPath = "nexa.ico"

# Load PNG
$png = [System.Drawing.Image]::FromFile((Resolve-Path $pngPath))

# Create standard Windows icon sizes
$sizes = @(16, 32, 48, 64, 128, 256)
$bitmaps = @()

foreach ($size in $sizes) {
    $bmp = New-Object System.Drawing.Bitmap($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bmp)
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $graphics.DrawImage($png, 0, 0, $size, $size)
    $graphics.Dispose()
    $bitmaps += $bmp
}

# Save as .ico file
$stream = [System.IO.FileStream]::new($icoPath, [System.IO.FileMode]::Create)
$writer = [System.IO.BinaryWriter]::new($stream)

# ICO Header
$writer.Write([UInt16]0)  # Reserved
$writer.Write([UInt16]1)  # Type: 1 = ICO
$writer.Write([UInt16]$bitmaps.Count)  # Number of images

$offset = 6 + ($bitmaps.Count * 16)

foreach ($bmp in $bitmaps) {
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $imageData = $ms.ToArray()
    $ms.Dispose()

    # ICONDIRENTRY
    $writer.Write([Byte]$bmp.Width)
    $writer.Write([Byte]$bmp.Height)
    $writer.Write([Byte]0)  # Color palette
    $writer.Write([Byte]0)  # Reserved
    $writer.Write([UInt16]1)  # Color planes
    $writer.Write([UInt16]32)  # Bits per pixel
    $writer.Write([UInt32]$imageData.Length)
    $writer.Write([UInt32]$offset)

    $offset += $imageData.Length
}

foreach ($bmp in $bitmaps) {
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $imageData = $ms.ToArray()
    $writer.Write($imageData)
    $ms.Dispose()
    $bmp.Dispose()
}

$writer.Close()
$stream.Close()
$png.Dispose()

Write-Host "Successfully created nexa.ico with sizes: $($sizes -join ', ')"
