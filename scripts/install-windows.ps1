param(
    [string]$Root,
    [switch]$Check
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$agents = @(
    @{ Id = 'codex'; Name = 'Codex'; Invocation = '$likeadmin-koubo' }
    @{ Id = 'claude'; Name = 'Claude Code'; Invocation = '/likeadmin-koubo' }
    @{ Id = 'openclaw'; Name = 'OpenClaw'; Invocation = '/likeadmin-koubo' }
    @{ Id = 'workbuddy'; Name = 'WorkBuddy'; Invocation = '用 LikeAdmin 口播技能' }
)

$form = New-Object System.Windows.Forms.Form
$form.Text = '安装 LikeAdmin 数字人口播'
$form.StartPosition = 'CenterScreen'
$form.AutoScaleMode = 'Font'
$form.Font = New-Object System.Drawing.Font('Microsoft YaHei UI', 10)
$form.ClientSize = New-Object System.Drawing.Size(620, 410)
$form.MinimumSize = $form.Size

$body = New-Object System.Windows.Forms.FlowLayoutPanel
$body.Dock = 'Fill'
$body.FlowDirection = 'TopDown'
$body.WrapContents = $false
$body.AutoScroll = $true
$body.Padding = New-Object System.Windows.Forms.Padding(20, 17, 20, 17)
$form.Controls.Add($body)

function Add-Text([string]$Text) {
    $label = New-Object System.Windows.Forms.Label
    $label.AutoSize = $true
    $label.MaximumSize = New-Object System.Drawing.Size(550, 0)
    $label.Margin = New-Object System.Windows.Forms.Padding(3, 8, 3, 4)
    $label.Text = $Text
    $body.Controls.Add($label)
    return $label
}

function Add-Button([string]$Text, [scriptblock]$Action) {
    $button = New-Object System.Windows.Forms.Button
    $button.AutoSize = $true
    $button.MinimumSize = New-Object System.Drawing.Size(0, 32)
    $button.Padding = New-Object System.Windows.Forms.Padding(6, 0, 6, 0)
    $button.Text = $Text
    $button.Add_Click($Action)
    $body.Controls.Add($button)
    return $button
}

function Show-Problem([string]$Text) {
    [void][System.Windows.Forms.MessageBox]::Show($form, $Text, $form.Text, 'OK', 'Warning')
}

$agentHelp = Add-Text '1. 选择你要用的 Agent'
$picker = New-Object System.Windows.Forms.ComboBox
$picker.DropDownStyle = 'DropDownList'
$picker.Width = 235
foreach ($agent in $agents) {
    [void]$picker.Items.Add($agent.Name)
}
$picker.SelectedIndex = 0
$body.Controls.Add($picker)
$checkUpdates = Add-Button '检查更新' { Open-SetupTerminal -Update }

$keyHelp = Add-Text "2. 准备自己的 LikeAdmin API Key`n在算力超市注册或登录，进入「个人中心 → API 密钥」，创建并复制密钥。"
$siteButton = Add-Button '打开算力超市注册或创建密钥' {
    try { Start-Process 'https://api.likeadmin.cn/' }
    catch { Show-Problem '请在浏览器打开 https://api.likeadmin.cn/。' }
}
$inputHelp = Add-Text '复制后回到这里。已有密钥可以直接跳到输入，等新开的终端提示后再粘贴。'
$status = Add-Text ''
$example = New-Object System.Windows.Forms.TextBox
$example.Multiline = $true
$example.ReadOnly = $true
$example.Width = 550
$example.Height = 62
$example.Visible = $false

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 250
$install = @{ Process = $null; StatusDir = $null; Update = $false }

function Open-SetupTerminal([switch]$Update) {
    try {
        $agent = $agents[$picker.SelectedIndex]
        $install.Update = [bool]$Update
        $install.StatusDir = Join-Path ([IO.Path]::GetTempPath()) ('likeadmin-koubo-' + [guid]::NewGuid())
        [void][IO.Directory]::CreateDirectory($install.StatusDir)
        $env:KOUBO_WINDOWS_STATUS_DIR = $install.StatusDir
        try {
            $operation = if ($Update) { '--update' } else { '--enter-key' }
            $arguments = '/d /v:off /s /k ""%KOUBO_WINDOWS_INSTALLER%" {0} --agent {1} --no-launch"' -f $operation, $agent.Id
            $install.Process = Start-Process -FilePath $env:ComSpec -ArgumentList $arguments -WindowStyle Normal -PassThru
        } finally {
            Remove-Item Env:KOUBO_WINDOWS_STATUS_DIR -ErrorAction SilentlyContinue
        }
        $next.Enabled = $false
        $picker.Enabled = $false
        $checkUpdates.Enabled = $false
        $status.Text = if ($Update) {
            '请在终端查看当前版本和更新内容。有更新时，按 Y 确认后开始下载。'
        } else {
            "3. 在新开的终端输入密钥`n首次可能先下载 Node.js。看到密钥提示后，用 Ctrl+V、终端的粘贴菜单或键入，再按回车。输入时屏幕上不会显示字符。"
        }
        $timer.Start()
    } catch {
        if ($install.StatusDir) {
            Remove-Item -LiteralPath $install.StatusDir -Recurse -Force -ErrorAction SilentlyContinue
        }
        Show-Problem "没能打开终端。请确认已完整解压后重试。`n$($_.Exception.Message)"
    }
}
$next = Add-Button '已有密钥，直接去输入' { Open-SetupTerminal }
$body.Controls.Add($example)
$copy = Add-Button '复制试用提示词' {
    try { [System.Windows.Forms.Clipboard]::SetText($example.Text) }
    catch { Show-Problem '可以选中上方文字，按 Ctrl+C 复制。' }
}
$copy.Visible = $false
$open = Add-Button '打开 Agent 命令行' {
    try {
        $agent = $agents[$picker.SelectedIndex]
        $arguments = '/d /v:off /s /k ""%KOUBO_WINDOWS_INSTALLER%" --open-agent {0}"' -f $agent.Id
        Start-Process -FilePath $env:ComSpec -ArgumentList $arguments -WindowStyle Normal
    } catch { Show-Problem "请手动打开所选 Agent。`n$($_.Exception.Message)" }
}
$open.Visible = $false

function Read-InstallResult {
    $resultFile = Join-Path $install.StatusDir 'exit-code'
    $code = Get-Content -LiteralPath $resultFile -TotalCount 1 -ErrorAction SilentlyContinue
    if ($code -match '^-?\d+$') { return [int]$code }
    if ($install.Process.HasExited) { return -1 }
    return $null
}

function Show-InstallResult([int]$Code) {
    $checkUpdates.Enabled = $true
    if ($install.Update) {
        $status.Text = if ($Code -eq 0) {
            '检查结束。请在终端查看版本、更新结果和后续使用步骤。'
        } else {
            '检查更新未完成。请查看终端里的原因，处理后可再次检查。'
        }
        $next.Enabled = $true
        $picker.Enabled = $true
        return
    }
    if ($Code -ne 0) {
        $status.Text = if ($Code -eq -1) {
            '安装终端已关闭。点「重试安装」可重新输入密钥。'
        } else {
            '安装未完成。请看安装终端最后几行的错误，修正后点「重试安装」。'
        }
        $picker.Enabled = $true
        $next.Text = '重试安装'
        $next.Enabled = $true
        return
    }
    $agent = $agents[$picker.SelectedIndex]
    $agentHelp.Visible = $false
    $picker.Visible = $false
    $checkUpdates.Visible = $false
    $keyHelp.Visible = $false
    $siteButton.Visible = $false
    $inputHelp.Visible = $false
    $next.Visible = $false
    $status.Text = switch ($agent.Id) {
        'workbuddy' { '安装文件已生成。按安装终端里的路径添加连接器、导入技能 ZIP，然后在 WorkBuddy 聊天框粘贴下方示例。' }
        'openclaw' { '安装成功。打开 OpenClaw 的新会话，在聊天框粘贴下方示例并发送。' }
        default { "安装成功。打开或重开 $($agent.Name)，新建会话，把下方文字粘贴到聊天框发送。首次使用请按 Agent 的提示登录。" }
    }
    $example.Text = $agent.Invocation + ' 帮我用本地照片做普通竖屏口播。先推荐两种风格并发预览图，等我确认报价再试拍。'
    $example.Visible = $true
    $copy.Visible = $true
    if ($agent.Id -in 'codex', 'claude') {
        $open.Text = "打开 $($agent.Name) 命令行"
        $open.Visible = $true
    }
}

$timer.Add_Tick({
    $code = Read-InstallResult
    if ($null -eq $code) { return }
    $timer.Stop()
    Remove-Item -LiteralPath $install.StatusDir -Recurse -Force -ErrorAction SilentlyContinue
    $install.StatusDir = $null
    $install.Process.Dispose()
    Show-InstallResult $code
    if ($code -eq 0) { $form.Activate() }
})

try {
    if ($Check) {
        $install.Update = $true
        Show-InstallResult 1
        if (-not $checkUpdates.Enabled -or $status.Text -notmatch '检查更新') { throw 'Update retry is unavailable.' }
        $install.Update = $false
        Show-InstallResult 1
        if (-not $next.Enabled) { throw 'Retry is unavailable after a failed install.' }
        foreach ($index in 0..1) {
            $picker.SelectedIndex = $index
            Show-InstallResult 0
            if (-not $example.Text.StartsWith($agents[$index].Invocation + ' ')) { throw 'Agent invocation is missing.' }
        }
        return
    }
    $env:KOUBO_WINDOWS_INSTALLER = Join-Path $Root '安装.cmd'
    [void]$form.ShowDialog()
} finally {
    $timer.Dispose()
    $form.Dispose()
    if ($install.StatusDir) {
        Remove-Item -LiteralPath $install.StatusDir -Recurse -Force -ErrorAction SilentlyContinue
        $install.Process.Dispose()
    }
}
