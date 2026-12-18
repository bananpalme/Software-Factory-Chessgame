import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('index.html has the heading "Factory Chess"', () => {
  const headings = [...html.matchAll(/<h1>(.*?)<\/h1>/g)].map((m) => m[1]);
  assert.deepEqual(headings, ['Factory Chess']);
});

test('the heading comes before the board', () => {
  const heading = html.indexOf('<h1>Factory Chess</h1>');
  const board = html.indexOf('id="board"');
  assert.ok(heading !== -1 && board !== -1);
  assert.ok(heading < board);
});
