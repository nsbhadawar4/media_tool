import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInline, plainInline, safeHref } from '../lib/knowledge/inline';

test('bold, italic and links become tokens; plain text stays text', () => {
  assert.deepEqual(parseInline('The war began on **1 September 1939** in *Europe*.'), [
    { kind: 'text', text: 'The war began on ' },
    { kind: 'bold', children: [{ kind: 'text', text: '1 September 1939' }] },
    { kind: 'text', text: ' in ' },
    { kind: 'italic', children: [{ kind: 'text', text: 'Europe' }] },
    { kind: 'text', text: '.' },
  ]);
  assert.deepEqual(parseInline('See [Commons](https://commons.wikimedia.org/wiki/Main_Page).'), [
    { kind: 'text', text: 'See ' },
    { kind: 'link', href: 'https://commons.wikimedia.org/wiki/Main_Page', children: [{ kind: 'text', text: 'Commons' }] },
    { kind: 'text', text: '.' },
  ]);
  assert.deepEqual(parseInline('no markers at all'), [{ kind: 'text', text: 'no markers at all' }]);
  assert.deepEqual(parseInline('2 * 3 * 4'), [{ kind: 'text', text: '2 * 3 * 4' }], 'a lone asterisk with spaces is not italic');
});

test('unsafe link targets are rendered as plain text, never as links', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,hi', '//evil.example/x', 'vbscript:x']) {
    const tokens = parseInline(`[click](${bad})`);
    assert.deepEqual(tokens, [{ kind: 'text', text: 'click' }], bad);
  }
  assert.equal(safeHref('/knowledge/world-war-ii'), '/knowledge/world-war-ii');
  assert.equal(safeHref('//evil.example'), null);
  assert.equal(safeHref('/\\evil.example'), null, 'a backslash path leaves the site in browsers');
  assert.equal(safeHref('https://example.com/a b'), 'https://example.com/a%20b');
});

test('HTML in the text is just text (the renderer never interprets markup)', () => {
  assert.deepEqual(parseInline('<img src=x onerror=alert(1)>'), [{ kind: 'text', text: '<img src=x onerror=alert(1)>' }]);
  assert.equal(plainInline('**Bold** and [link](https://x.org) and *it*'), 'Bold and link and it');
});
