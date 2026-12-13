// 用 sharp 把 public/icon.svg 渲染成各平台需要的 PNG 图标
// 用法：node scripts/make-icons.mjs [icon.svg 路径] [输出目录]
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;

function findRepoRoot(start) {
  let dir = start;
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(dir, 'public', 'icon.svg'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

const repoRoot = findRepoRoot(here);
const svgPath = process.argv[2]
  ?? (repoRoot ? path.join(repoRoot, 'public', 'icon.svg') : path.join(here, '..', '..', '..', 'public', 'icon.svg'));
const outDir = process.argv[3] ?? path.join(here, '..', 'build');

if (!fs.existsSync(svgPath)) {
  console.error(`找不到图标文件：${svgPath}`);
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const svg = fs.readFileSync(svgPath);
for (const [name, size] of [['icon-512.png', 512], ['icon-256.png', 256], ['icon-128.png', 128]]) {
  await sharp(svg, { density: 300 }).resize(size, size).png().toFile(path.join(outDir, name));
  console.log('生成', name);
}
fs.copyFileSync(path.join(outDir, 'icon-512.png'), path.join(outDir, 'icon.png'));
console.log('图标输出目录：', outDir);
