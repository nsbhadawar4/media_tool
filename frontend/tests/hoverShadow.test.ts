/**
 * Design rule: hovering never adds a shadow. Hover feedback is a border, a colour or a small
 * lift. This reads the stylesheets and every class name in the source, so a new hover shadow
 * fails here instead of reaching a page.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(__dirname, '..');

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? files(path, ext) : ext.test(entry.name) ? [path] : [];
  });
}

const sources = (ext: RegExp) => ['app', 'components', 'lib'].flatMap((dir) => files(join(ROOT, dir), ext));

test('no stylesheet rule adds a shadow on hover', () => {
  const found: string[] = [];
  for (const file of sources(/\.css$/)) {
    const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selector, body] of css.matchAll(/([^{}]*:hover[^{}]*)\{([^{}]*)\}/g)) {
      const shadow = /(?:box-shadow|text-shadow)\s*:(?!\s*none)|drop-shadow\(/.test(body);
      if (shadow) found.push(`${relative(ROOT, file)}: ${selector.trim()}`);
    }
  }
  assert.deepEqual(found, []);
});

test('no class name adds a shadow on hover', () => {
  const found: string[] = [];
  for (const file of sources(/\.tsx?$/)) {
    for (const [name] of readFileSync(file, 'utf8').matchAll(/[^\s"'`]*hover[^\s"'`]*:!?\[?(?:box-|drop-|text-|inset-)?shadow[^\s"'`]*/g)) {
      if (!/shadow-none$/.test(name)) found.push(`${relative(ROOT, file)}: ${name}`);
    }
  }
  assert.deepEqual(found, []);
});
