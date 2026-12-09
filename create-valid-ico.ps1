# Create a valid .ico file compatible with C# compiler
Add-Type -AssemblyName System.Drawing

$pngPath = "logo.png"
$icoPath = "nexa.ico"

# Load PNG
$png = [System.Drawing.Image]::FromFile((Resolve-Path $pngPath))

# Create only standard sizes that work with csc.exe
$sizes = @(16, 32, 48, 64)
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

# Save as .ico using built-in .NET method (more compatible)
$ms = New-Object System.IO.MemoryStream
$icon = [System.Drawing.Icon]::FromHandle($bitmaps[2].GetHicon())

try {
    $fs = [System.IO.File]::Create($icoPath)

    # Write ICO header
    $writer = [System.IO.BinaryWriter]::new($fs)
    $writer.Write([UInt16]0)  # Reserved
    $writer.Write([UInt16]1)  # Type: ICO
    $writer.Write([UInt16]$bitmaps.Count)

    $offset = 6 + ($bitmaps.Count * 16)
    $imageDataList = @()

    # Prepare image data
    foreach ($bmp in $bitmaps) {
        $ms2 = New-Object System.IO.MemoryStream
        $bmp.Save($ms2, [System.Drawing.Imaging.ImageFormat]::Png)
        $imageDataList += ,$ms2.ToArray()
        $ms2.Dispose()
    }

    # Write directory entries
    for ($i = 0; $i -lt $bitmaps.Count; $i++) {
        $bmp = $bitmaps[$i]
        $imageData = $imageDataList[$i]

        $width = if ($bmp.Width -eq 256) { 0 } else { [Byte]$bmp.Width }
        $height = if ($bmp.Height -eq 256) { 0 } else { [Byte]$bmp.Height }

        $writer.Write($width)
        $writer.Write($height)
        $writer.Write([Byte]0)  # Color count
        $writer.Write([Byte]0)  # Reserved
        $writer.Write([UInt16]1)  # Color planes
        $writer.Write([UInt16]32)  # Bits per pixel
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

    Write-Host "Successfully created nexa.ico (compatible with csc.exe)"
} catch {
    Write-Host "Error: $($_.Exception.Message)"
} finally {
    foreach ($bmp in $bitmaps) {
        $bmp.Dispose()
    }
    $png.Dispose()
    $icon.Dispose()
}
