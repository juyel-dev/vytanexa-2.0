import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// Route Handlers must answer 401/403 JSON. `requireRole()` redirects to /login,
// which fetch() follows, so a denied write reads as a 200 and the UI shows a
// false success (issue #139). Server Components may keep using `requireRole`.
const API_ROOT = join(process.cwd(), 'src', 'app', 'api');

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return name === 'route.ts' ? [full] : [];
  });
}

test('no API route handler calls the redirecting requireRole()', () => {
  const offenders = routeFiles(API_ROOT).filter((file) =>
    /\brequireRole\(/.test(readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')),
  );
  assert.deepEqual(offenders, []);
});

test('admin API routes that guard with requireRoleApi return the error response', () => {
  const bad = routeFiles(join(API_ROOT, 'admin')).filter((file) => {
    const src = readFileSync(file, 'utf8');
    return src.includes('requireRoleApi(') && !/if \('error' in \w+\) return \w+\.error;/.test(src);
  });
  assert.deepEqual(bad, []);
});
