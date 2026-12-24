import { existsSync, readFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { localConfigDir } from './local-profile.mjs';

export const defaultModel = 'ggml-base-q5_1.bin';

export function mediaPaths({ platform = process.platform, env = process.env, configDir = localConfigDir(), exists = existsSync } = {}) {
  const directory = join(configDir, 'media');
  const windows = platform === 'win32';
  const managedPython = join(directory, 'venv', windows ? 'Scripts' : 'bin', windows ? 'python.exe' : 'python');
  const managedModel = join(directory, defaultModel);
  const managedFFmpeg = join(directory, 'bin', windows ? 'ffmpeg.exe' : 'ffmpeg');
  const managedFFprobe = join(directory, 'bin', windows ? 'ffprobe.exe' : 'ffprobe');
  const managedWhisper = join(directory, 'whisper-bin', windows ? 'whisper-cli.exe' : 'whisper-cli');
  const whisperBinding = !env.KOUBO_WHISPER && exists(join(directory, 'whisper-python'));
  const browserFile = join(directory, 'chromium-path.txt');
  const installedBrowser = exists(browserFile) ? readFileSync(browserFile, 'utf8').trim() : undefined;
  return {
    directory, managedPython, managedModel,
    python: env.KOUBO_PYTHON || (exists(managedPython) ? managedPython : windows ? 'python' : 'python3'),
    ffmpeg: env.KOUBO_FFMPEG || (exists(managedFFmpeg) ? managedFFmpeg : 'ffmpeg'),
    ffprobe: env.KOUBO_FFPROBE || (exists(managedFFprobe) ? managedFFprobe : 'ffprobe'),
    whisper: env.KOUBO_WHISPER || (exists(managedWhisper) ? managedWhisper : 'whisper-cli'),
    whisperBinding, managedWhisper,
    model: env.WHISPER_MODEL || (exists(managedModel) ? managedModel : undefined),
    chrome: env.KOUBO_CHROME || (installedBrowser && exists(installedBrowser) ? installedBrowser : undefined),
  };
}

export function mediaEnvironment(env = process.env) {
  const media = mediaPaths({ env });
  const configured = {
    ...env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8',
    KOUBO_FFMPEG: media.ffmpeg, KOUBO_FFPROBE: media.ffprobe, KOUBO_WHISPER: media.whisper,
  };
  if (media.model) configured.WHISPER_MODEL = media.model;
  if (media.chrome) configured.KOUBO_CHROME = media.chrome;
  if (media.whisperBinding) configured.KOUBO_WHISPER_PYTHON = '1';
  if (process.platform === 'linux' && media.whisper === media.managedWhisper) {
    configured.LD_LIBRARY_PATH = [dirname(media.whisper), env.LD_LIBRARY_PATH].filter(Boolean).join(delimiter);
  }
  delete configured.LIKEADMIN_API_KEY;
  delete configured.KOUBO_LIKEADMIN_HELPER;
  return configured;
}
