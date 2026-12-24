import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

export async function chooseLocalFile({
  prompt, label, extensions, macTypes, kdeFilter, unavailable,
}, { platform = process.platform, env = process.env, run = exec } = {}) {
  const options = { timeout: 90_000, encoding: 'utf8', windowsHide: false };
  const patterns = extensions.map(extension => '*' + extension);
  if (platform === 'darwin') {
    try {
      const typeFilter = macTypes ? ' of type {' + macTypes.map(type => JSON.stringify(type)).join(', ') + '}' : '';
      const { stdout } = await run('/usr/bin/osascript', [
        '-e', 'use scripting additions',
        '-e', `set selectedFile to choose file with prompt "${prompt}"${typeFilter}`,
        '-e', 'return POSIX path of selectedFile',
      ], options);
      return stdout.trimEnd() || null;
    } catch (error) {
      if (error.stderr?.includes('(-128)')) return null;
    }
  } else if (platform === 'win32') {
    try {
      const script = [
        'Add-Type -AssemblyName System.Windows.Forms',
        '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false',
        '$dialog = New-Object System.Windows.Forms.OpenFileDialog',
        `$dialog.Title = "${prompt}"`,
        `$dialog.Filter = "${label}|${patterns.join(';')}"`,
        'try { if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::WriteLine($dialog.FileName) } } finally { $dialog.Dispose() }',
      ].join('; ');
      const encoded = Buffer.from(script, 'utf16le').toString('base64');
      const { stdout } = await run('powershell.exe', ['-NoProfile', '-STA', '-EncodedCommand', encoded], options);
      return stdout.trimEnd() || null;
    } catch {}
  } else if (platform === 'linux' && (env.DISPLAY || env.WAYLAND_DISPLAY)) {
    const filter = [...patterns, ...patterns.map(pattern => pattern.toUpperCase())].join(' ');
    const pickers = [
      ['zenity', ['--file-selection', '--title=' + prompt, '--file-filter=' + label + ' | ' + filter]],
      ['kdialog', ['--title', prompt, '--getopenfilename', '.', kdeFilter ?? filter]],
    ];
    for (const [command, args] of pickers) {
      try {
        const { stdout } = await run(command, args, options);
        return stdout.trimEnd() || null;
      } catch (error) {
        if (error.code === 1 && !error.stderr?.trim()) return null;
      }
    }
  }
  throw new Error(unavailable);
}
