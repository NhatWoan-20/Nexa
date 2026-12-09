# Render SVG to high-resolution PNG using Chrome/Edge headless
param(
    [int]$Size = 2048
)

$svgPath = "WebApp\logo.svg"
$outputPath = "logo-hq.png"

Write-Host "Rendering SVG to ${Size}x${Size} PNG..." -ForegroundColor Cyan

# Create temporary HTML that renders SVG at target size
$svgContent = Get-Content $svgPath -Raw
$tempHtml = @"
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <style>
        * { margin: 0; padding: 0; }
        body {
            width: ${Size}px;
            height: ${Size}px;
            background: transparent;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        svg {
            width: ${Size}px !important;
            height: ${Size}px !important;
            max-width: ${Size}px;
            max-height: ${Size}px;
        }
    </style>
</head>
<body>
$svgContent
<script>
    // Force SVG to exact size
    const svg = document.querySelector('svg');
    if (svg) {
        svg.setAttribute('width', '${Size}');
        svg.setAttribute('height', '${Size}');
    }
</script>
</body>
</html>
"@

$tempDir = New-Item -ItemType Directory -Path "bin\temp-svg-render" -Force
$tempHtmlPath = Join-Path $tempDir "render.html"
Set-Content -Path $tempHtmlPath -Value $tempHtml -Encoding UTF8

Write-Host "Created temporary HTML: $tempHtmlPath" -ForegroundColor Gray

# Find Chrome or Edge
$browsers = @(
    "${env:ProgramFiles}\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles}\Microsoft\Edge\Application\msedge.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
)

$browser = $null
foreach ($path in $browsers) {
    if (Test-Path $path) {
        $browser = $path
        Write-Host "Using browser: $browser" -ForegroundColor Green
        break
    }
}

if (-not $browser) {
    Write-Host "Chrome or Edge not found! Install one to render SVG." -ForegroundColor Red
    exit 1
}

# Render using headless Chrome/Edge
$outputFullPath = Resolve-Path "." | Join-Path -ChildPath $outputPath
$tempHtmlFullPath = Resolve-Path $tempHtmlPath

Write-Host "Rendering with headless browser..." -ForegroundColor Yellow

& $browser `
    --headless `
    --disable-gpu `
    --screenshot="$outputFullPath" `
    --window-size=$Size,$Size `
    --default-background-color=0 `
    --hide-scrollbars `
    "file:///$($tempHtmlFullPath -replace '\\','/')"

Start-Sleep -Seconds 2

if (Test-Path $outputPath) {
    $fileSize = [Math]::Round((Get-Item $outputPath).Length / 1KB, 2)
    Write-Host "Successfully created $outputPath (${Size}x${Size})" -ForegroundColor Green
    Write-Host "File size: $fileSize KB" -ForegroundColor Cyan

    # Copy to target locations
    Copy-Item $outputPath "WebApp\$outputPath" -Force
    Write-Host "Copied to WebApp\$outputPath" -ForegroundColor Green

    if (Test-Path "bin\Debug") {
        Copy-Item $outputPath "bin\Debug\$outputPath" -Force
        Copy-Item $outputPath "bin\Debug\WebApp\$outputPath" -Force -ErrorAction SilentlyContinue
        Write-Host "Copied to bin\Debug\" -ForegroundColor Green
    }

    Write-Host "`nSVG rendered successfully! Logo will be crystal clear." -ForegroundColor Green
} else {
    Write-Host "Failed to create PNG! Check browser output." -ForegroundColor Red
}

# Cleanup
Remove-Item $tempDir -Recurse -Force -ErrorAction SilentlyContinue
