#!/usr/bin/env node
// Guard against the "z-topbar was never defined" class of bug: a named z-index
// utility (z-topbar, z-sheet, ...) that is missing from tailwind.config.ts
// generates no CSS, so the element silently gets z-index: auto and overlaps.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const webDir = new URL('../apps/web/', import.meta.url).pathname;
const config = readFileSync(join(webDir, 'tailwind.config.ts'), 'utf8');
const block = config.match(/zIndex:\s*\{([\s\S]*?)\}/);
if (!block) {
  console.error('[check-z-index] zIndex block not found in tailwind.config.ts');
  process.exit(1);
}
const defined = new Set([...block[1].matchAll(/^\s*['"]?([a-z][\w-]*)['"]?\s*:/gm)].map((m) => m[1]));
const builtin = new Set(['auto']);

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(tsx|ts)$/.test(name)) files.push(full);
  }
})(join(webDir, 'src'));

const bad = [];
for (const file of files) {
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    for (const m of line.matchAll(/(?<![\w-])-?z-([a-z][a-z0-9-]*)(?![\w[-])/g)) {
      if (!defined.has(m[1]) && !builtin.has(m[1])) bad.push(`${file.replace(webDir, '')}:${i + 1} z-${m[1]}`);
    }
  });
}
if (bad.length) {
  console.error('[check-z-index] undefined z-index utilities (add to tailwind.config.ts zIndex):\n  ' + bad.join('\n  '));
  process.exit(1);
}
console.log(`[check-z-index] OK — ${[...defined].join(', ')}`);
