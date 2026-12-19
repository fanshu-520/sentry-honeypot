param([ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._-]*$')][string]$Target='honeypot-admin',
      [ValidateSet('Dashboard','Check')][string]$Mode='Dashboard')
$ErrorActionPreference='Stop'
$ssh=(Get-Command ssh.exe).Source
$flags=@('-o','StrictHostKeyChecking=yes','-o','BatchMode=yes','-o','ServerAliveInterval=20','-o','ConnectTimeout=12')
$tunnel=$null
try {
$start=New-Object System.Diagnostics.ProcessStartInfo
$start.FileName=$ssh
$start.WorkingDirectory=$PSScriptRoot
$start.UseShellExecute=$false
$start.CreateNoWindow=$true
$start.RedirectStandardInput=$true
$start.RedirectStandardOutput=$true
$start.Arguments=($flags -join ' ') + ' -T -o ExitOnForwardFailure=yes -L 127.0.0.1:18660:127.0.0.1:18660 '+$target+' "sudo -n cat /opt/ssh-sentry/web.token && exec cat >/dev/null"'
$tunnel=[Diagnostics.Process]::Start($start)
$firstLine=$tunnel.StandardOutput.ReadLineAsync()
if(!$firstLine.Wait(22000)){throw 'Timed out while opening SSH tunnel.'}
$token=$firstLine.Result
if($token -cnotmatch '^[0-9a-f]{64}$' -or $tunnel.HasExited){throw 'SSH tunnel failed. Check the SSH alias and local port 18660.'}

$url='http://127.0.0.1:18660/'
$headers=@{Authorization=('Bearer '+$token)}
if($Mode -eq 'Check'){
    $result=Invoke-RestMethod -UseBasicParsing -Uri ($url+'api/86400') -Headers $headers -TimeoutSec 12 -MaximumRedirection 0
    if($null -eq $result.total){throw 'No statistics received.'}
    Write-Output ('SSH tunnel OK. Online={0}, connections={1}, login attempts={2}' -f $result.online,$result.total,$result.attempts)
    foreach($path in @('','ui.css','ui.js')){
        $response=Invoke-WebRequest -UseBasicParsing -Uri ($url+$path) -TimeoutSec 10
        Write-Output ('HTTP {0} /{1} ({2} bytes)' -f $response.StatusCode,$path,$response.RawContentLength)
    }
    return
}
$launch=Invoke-RestMethod -UseBasicParsing -Method Post -Uri ($url+'api/launch') -Headers $headers -TimeoutSec 12 -MaximumRedirection 0
$headers.Clear()
$token=$null
if($launch.value -cnotmatch '^[0-9a-f]{64}$'){throw 'No launch ticket received.'}
Start-Process -FilePath ($url+'#open='+$launch.value)
$launch=$null
Write-Host 'SSH dashboard open. Keep this window running. Press Enter to disconnect.'
while(!$tunnel.HasExited){
    if([Console]::KeyAvailable -and [Console]::ReadKey($true).Key -eq 'Enter'){break}
    Start-Sleep -Milliseconds 400
}
if($tunnel.HasExited){throw 'Disconnected. Open the dashboard launcher again.'}
} finally {
    if($null -ne $tunnel){
        if(!$tunnel.HasExited){
            $tunnel.StandardInput.Close()
            if(!$tunnel.WaitForExit(2500)){$tunnel.Kill()}
        }
        $tunnel.Dispose()
    }
}
