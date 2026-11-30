$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

. (Join-Path $PSScriptRoot 'network-config.ps1')

$script:ApiProcess = $null
$script:WebProcess = $null

function Stop-ProcessTree {
    param($Process)

    if ($Process -and -not $Process.HasExited) {
        Write-Host "Stopping process tree: $($Process.Id)" -ForegroundColor Yellow
        & taskkill.exe /PID $Process.Id /T /F 2>$null | Out-Null
    }
}

function Stop-DevServers {
    Stop-ProcessTree $script:WebProcess
    Stop-ProcessTree $script:ApiProcess

    $script:WebProcess = $null
    $script:ApiProcess = $null
}

function Start-DevServers {
    Write-Host 'Starting X-VTU API...' -ForegroundColor Cyan

    $script:ApiProcess = Start-Process `
        -FilePath $env:ComSpec `
        -ArgumentList '/c', 'npm run dev:api' `
        -WorkingDirectory $ProjectRoot `
        -PassThru `
        -NoNewWindow

    Start-Sleep -Seconds 3

    Write-Host 'Starting X-VTU frontend...' -ForegroundColor Cyan

    $script:WebProcess = Start-Process `
        -FilePath $env:ComSpec `
        -ArgumentList '/c', 'npm run dev:web' `
        -WorkingDirectory $ProjectRoot `
        -PassThru `
        -NoNewWindow

    Write-Host ''
    Write-Host 'X-VTU development servers started.' -ForegroundColor Green
    Write-Host 'Press Ctrl+C to stop both servers and the network monitor.'
    Write-Host ''
}

try {
    $currentIP = Get-WifiIPv4

    if (-not $currentIP) {
        throw 'No active Wi-Fi IPv4 address was found. Connect to Wi-Fi and try again.'
    }

    Update-NetworkConfig -IP $currentIP
    Start-DevServers

    while ($true) {
        Start-Sleep -Seconds 5

        $newIP = Get-WifiIPv4

        if (-not $newIP) {
            Write-Host 'Wi-Fi unavailable. Waiting for reconnection...' -ForegroundColor Yellow
            continue
        }

        if ($newIP -ne $currentIP) {
            Write-Host ''
            Write-Host "Network address changed: $currentIP -> $newIP" -ForegroundColor Yellow
            Write-Host 'Updating configuration and restarting X-VTU...' -ForegroundColor Cyan

            Stop-DevServers

            Update-NetworkConfig -IP $newIP

            $currentIP = $newIP

            Start-DevServers
        }

        if (
            ($script:ApiProcess -and $script:ApiProcess.HasExited) -or
            ($script:WebProcess -and $script:WebProcess.HasExited)
        ) {
            Write-Host 'A development server stopped unexpectedly. Restarting both...' -ForegroundColor Yellow

            Stop-DevServers
            Start-DevServers
        }
    }
}
finally {
    Write-Host ''
    Write-Host 'Stopping X-VTU development environment...' -ForegroundColor Yellow
    Stop-DevServers
    Write-Host 'X-VTU development environment stopped.' -ForegroundColor Green
}