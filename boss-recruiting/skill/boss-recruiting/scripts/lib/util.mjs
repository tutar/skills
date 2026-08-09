import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const jitter = (min = 250, max = 650) => sleep(Math.floor(min + Math.random() * (max - min)));
export const sha256 = data => createHash('sha256').update(data).digest('hex');
export const json = value => JSON.stringify(value ?? null);
export const parseJson = (value, fallback = null) => { try { return JSON.parse(value); } catch { return fallback; } };
export const iso = value => new Date(value || Date.now()).toISOString();
export const safeName = value => String(value || 'file').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 120);
export async function atomicWrite(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, data);
  const { rename } = await import('node:fs/promises');
  await rename(tmp, file);
}
export function walkUrls(value, found = []) {
  if (!value) return found;
  if (typeof value === 'string') {
    if (/^https?:\/\//i.test(value) && !found.includes(value)) found.push(value);
    return found;
  }
  if (Array.isArray(value)) for (const item of value) walkUrls(item, found);
  else if (typeof value === 'object') for (const item of Object.values(value)) walkUrls(item, found);
  return found;
}
export function bodyText(body) {
  const parts = [];
  const walk = value => {
    if (typeof value === 'string' && value.trim() && !/^https?:\/\//i.test(value)) parts.push(value.trim());
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(body);
  return [...new Set(parts)].join('\n');
}
