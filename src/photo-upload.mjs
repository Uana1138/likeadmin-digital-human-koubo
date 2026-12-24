import { openAsBlob } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { basename, extname, isAbsolute } from 'node:path';
import { chooseLocalFile } from './local-file-picker.mjs';

const maxBytes = 512 * 1024 ** 2;
const photoMimes = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

function imageType(header) {
  if (header.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

async function openPhoto(path) {
  const mime = photoMimes[extname(path).toLowerCase()];
  if (!isAbsolute(path) || !mime) throw new Error('请选择本机 JPG、PNG 或 WebP 照片，或提供其完整路径。');
  const info = await stat(path).catch(() => null);
  if (!info?.isFile() || info.size < 12 || info.size > maxBytes) throw new Error('照片无法读取，或超过 512 MiB 上传上限。');
  const file = await open(path, 'r');
  try {
    const header = Buffer.alloc(12);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    if (bytesRead !== header.length || imageType(header) !== mime) throw new Error('照片内容与文件扩展名不符。');
  } finally {
    await file.close();
  }
  return openAsBlob(path, { type: mime });
}

export function choosePhoto(options) {
  return chooseLocalFile({
    prompt: '选择要临时上传到 api.likeadmin.cn 的口播照片',
    label: '照片', extensions: Object.keys(photoMimes),
    macTypes: ['public.jpeg', 'public.png', 'org.webmproject.webp'],
    kdeFilter: 'image/jpeg image/png image/webp',
    unavailable: '当前环境无法打开选图窗口。请把照片拖进对话或给出完整路径。Linux 桌面可用 Zenity 或 KDialog。',
  }, options);
}

export function makePhotoUpload({ api, production, pick = choosePhoto }) {
  return async function upload({ imageFile, chooseLocal, confirmUpload, project, role }) {
    if (confirmUpload !== true) throw new Error('请先确认将这张本机照片传到 api.likeadmin.cn 临时存储。');
    if (Boolean(imageFile) === Boolean(chooseLocal)) throw new Error('请在照片路径与本机选图窗口之间选一种。');
    if (Boolean(project) !== Boolean(role)) throw new Error('绑定角色时需要同时提供项目名和角色 ID。');
    const path = imageFile ?? await pick();
    if (!path) return { status: 'cancelled' };
    const image = await openPhoto(path);
    const { imageUrl, mimeType, size } = await api.uploadPhoto(image, basename(path));
    // Temporary storage may evict the file before the documented maximum.
    const imageExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    if (project) await production.role({ project, role, imageUrl, imageExpiresAt });
    return { status: 'uploaded', imageUrl, mimeType, size, imageExpiresAt, ...(project ? { project, role } : {}) };
  };
}
