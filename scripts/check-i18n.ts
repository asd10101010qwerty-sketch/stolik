// Проверка локализации.
//   node scripts/check-i18n.ts            — отчёт; код выхода 1, если есть проблемы
//   node scripts/check-i18n.ts --missing  — JSON-список строк без перевода (для переводчика)
//
// 1) Все строки в t('…'), tr('…'), msg('…'), msgv('…') должны иметь перевод в en и uz.
// 2) Русский текст в коде вне этих вызовов и комментариев считается непереведённым.
import fs from 'node:fs';
import path from 'node:path';
import { en } from '../shared/i18n/en.ts';
import { uz } from '../shared/i18n/uz.ts';

const ROOTS = ['client/src', 'server', 'shared'];
const SKIP = [path.join('shared', 'i18n'), path.join('server', 'tests')];
const CALL = /\b(?:t|tr|msg|msgv)\(\s*'((?:[^'\\]|\\.)*)'/g;
const CYR = /[А-Яа-яЁё]/;

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (SKIP.some((s) => p.startsWith(s))) return [];
    if (e.isDirectory()) return files(p);
    return /\.(ts|tsx)$/.test(e.name) ? [p] : [];
  });
}

/** Убирает комментарии, сохраняя строки (для номеров строк). */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

const keys = new Map<string, string>();
const stray: string[] = [];

for (const file of ROOTS.flatMap(files)) {
  const src = stripComments(fs.readFileSync(file, 'utf8'));
  for (const m of src.matchAll(CALL)) {
    const key = m[1]!.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
    if (!keys.has(key)) keys.set(key, file);
  }
  const withoutCalls = src.replace(CALL, "t('')");
  withoutCalls.split('\n').forEach((line, i) => {
    if (CYR.test(line)) stray.push(`${file}:${i + 1}: ${line.trim().slice(0, 140)}`);
  });
}

const missing = { en: [] as string[], uz: [] as string[] };
for (const key of keys.keys()) {
  if (!(key in en)) missing.en.push(key);
  if (!(key in uz)) missing.uz.push(key);
}
const unused = {
  en: Object.keys(en).filter((k) => !keys.has(k)),
  uz: Object.keys(uz).filter((k) => !keys.has(k)),
};

if (process.argv.includes('--missing')) {
  console.log(JSON.stringify([...new Set([...missing.en, ...missing.uz])], null, 1));
  process.exit(0);
}

console.log(`Строк для перевода: ${keys.size}`);
console.log(`Нет перевода — en: ${missing.en.length}, uz: ${missing.uz.length}`);
console.log(`Лишние переводы — en: ${unused.en.length}, uz: ${unused.uz.length}`);
console.log(`Русский текст вне t(): ${stray.length}`);
for (const s of stray.slice(0, 60)) console.log(`  ${s}`);
for (const k of missing.en.slice(0, 20)) console.log(`  [en] ${k}`);
for (const k of missing.uz.slice(0, 20)) console.log(`  [uz] ${k}`);
process.exit(missing.en.length || missing.uz.length || stray.length ? 1 : 0);
