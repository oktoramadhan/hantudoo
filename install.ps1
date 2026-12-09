# Installs (or updates) Hantudoo on Windows from the latest GitHub release.
#
#   irm https://raw.githubusercontent.com/oktoramadhan/hantudoo/main/install.ps1 | iex
#
# What it does: downloads the latest Windows installer, runs it silently (it installs
# for your user only, so no administrator password is needed) and opens Hantudoo.
# Your lists live in a .hantudoo folder in your home folder and are never touched.
#
# Option (environment variable):
#   $env:HANTUDOO_NO_OPEN = "1"   don't open the app afterwards
#
# Keep this file plain ASCII: Windows PowerShell 5 reads it with the system code page.

function Install-Hantudoo {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'   # the progress bar makes downloads very slow in PowerShell 5
    $repo = 'oktoramadhan/hantudoo'

    function Say($text) { Write-Host $text -ForegroundColor White }
    function Fail($text) { Write-Host $text -ForegroundColor Red }

    if ($env:OS -ne 'Windows_NT') {
        Fail 'This installer only runs on Windows.'
        return
    }
    if ($env:PROCESSOR_ARCHITECTURE -notin @('AMD64', 'ARM64')) {
        Fail 'This release is built for 64-bit Windows.'
        return
    }

    # Older Windows defaults to protocols GitHub no longer accepts.
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    $tmp = Join-Path ([IO.Path]::GetTempPath()) ('hantudoo-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tmp | Out-Null

    try {
        Say 'Looking for the latest Hantudoo...'
        $headers = @{ 'User-Agent' = 'hantudoo-installer'; 'Accept' = 'application/vnd.github+json' }
        try {
            $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/latest" -Headers $headers
        } catch {
            Fail 'Could not reach GitHub. Check your internet connection and try again.'
            return
        }

        $asset = $release.assets | Where-Object { $_.name -like '*_x64-setup.exe' } | Select-Object -First 1
        if (-not $asset) {
            Fail "The Windows installer isn't on the latest release ($($release.tag_name)) yet."
            Fail 'It is added a few minutes after a release is published. Please try again shortly.'
            return
        }

        $exe = Join-Path $tmp $asset.name
        Say "Downloading $($asset.name)..."
        try {
            Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $exe -Headers @{ 'User-Agent' = 'hantudoo-installer' }
        } catch {
            Fail 'The download failed. Check your internet connection and try again.'
            return
        }
        if (-not (Test-Path $exe) -or (Get-Item $exe).Length -lt 1MB) {
            Fail 'The download looks incomplete. Please try again.'
            return
        }

        # Close a running copy so it can be replaced.
        $running = Get-Process -Name 'hantudoo' -ErrorAction SilentlyContinue
        if ($running) {
            Say 'Closing the running Hantudoo...'
            $running | ForEach-Object { [void]$_.CloseMainWindow() }
            Start-Sleep -Seconds 3
            Get-Process -Name 'hantudoo' -ErrorAction SilentlyContinue | Stop-Process -Force
            Start-Sleep -Seconds 1
        }

        Say 'Installing...'
        $installer = Start-Process -FilePath $exe -ArgumentList '/S' -Wait -PassThru
        if ($installer.ExitCode -ne 0) {
            Fail "The installer stopped with code $($installer.ExitCode). Try running $($asset.name) by hand."
            return
        }

        Say "Hantudoo $($release.tag_name.TrimStart('v')) is installed."

        if (-not $env:HANTUDOO_NO_OPEN) {
            $app = Join-Path $env:LOCALAPPDATA 'Hantudoo\hantudoo.exe'
            $shortcut = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Hantudoo.lnk'
            if (Test-Path $app) {
                Start-Process -FilePath $app
            } elseif (Test-Path $shortcut) {
                Start-Process -FilePath $shortcut
            } else {
                Say 'Open it from the Start menu.'
            }
        }
    } finally {
        Remove-Item -Recurse -Force -Path $tmp -ErrorAction SilentlyContinue
    }
}

Install-Hantudoo
