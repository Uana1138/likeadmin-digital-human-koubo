import { basename, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { makeLikeAdmin } from '../src/likeadmin.mjs';
import { localConfigDir, localJson } from '../src/local-profile.mjs';
import { localEnvironment, mediaOrigins } from '../src/runtime.mjs';
import { marketCredentials } from '../src/credentials.mjs';
import { choosePhoto, makePhotoUpload } from '../src/photo-upload.mjs';

async function main() {
  const [file, ...extra] = process.argv.slice(2);
  if (file === '--help' || extra.length) {
    console.log('用法：node scripts/upload-photo.mjs [本机照片路径]');
    return;
  }
  if (!process.stdin.isTTY) throw new Error('请从交互终端运行，或在 Agent 内调用 likeadmin_photo_upload。');
  localEnvironment();
  const photo = file ? resolve(file) : await choosePhoto();
  if (!photo) return;
  const input = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await input.question(`将「${basename(photo)}」临时上传到 api.likeadmin.cn？输入 y 确认：`);
    if (answer.trim().toLowerCase() !== 'y') return;
  } finally {
    input.close();
  }
  const key = process.env.LIKEADMIN_API_KEY?.trim() || (await localJson(join(localConfigDir(), 'credentials.json'))).apiKey;
  const api = makeLikeAdmin({ site: process.env.LIKEADMIN_URL || undefined, key, loadKey: marketCredentials(), mediaOrigins: mediaOrigins() });
  const upload = makePhotoUpload({ api });
  console.log(JSON.stringify(await upload({ imageFile: photo, confirmUpload: true }), null, 2));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
