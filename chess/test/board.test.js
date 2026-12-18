import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FILES,
  createStartingPosition,
  squareColor,
  displayRows,
  pieceSymbol,
  pieceName,
} from '../src/board.js';

const EXPECTED = {
  a1: 'wr', b1: 'wn', c1: 'wb', d1: 'wq', e1: 'wk', f1: 'wb', g1: 'wn', h1: 'wr',
  a2: 'wp', b2: 'wp', c2: 'wp', d2: 'wp', e2: 'wp', f2: 'wp', g2: 'wp', h2: 'wp',
  a7: 'bp', b7: 'bp', c7: 'bp', d7: 'bp', e7: 'bp', f7: 'bp', g7: 'bp', h7: 'bp',
  a8: 'br', b8: 'bn', c8: 'bb', d8: 'bq', e8: 'bk', f8: 'bb', g8: 'bn', h8: 'br',
};

test('every square holds the expected starting piece or is empty', () => {
  const position = createStartingPosition();
  for (const file of FILES) {
    for (let rank = 1; rank <= 8; rank++) {
      const square = `${file}${rank}`;
      const piece = position.get(square);
      const actual = piece ? `${piece.color}${piece.type}` : undefined;
      assert.equal(actual, EXPECTED[square], `square ${square}`);
    }
  }
});

test('each side has 16 pieces, 32 in total', () => {
  const pieces = [...createStartingPosition().values()];
  assert.equal(pieces.length, 32);
  assert.equal(pieces.filter((p) => p.color === 'w').length, 16);
  assert.equal(pieces.filter((p) => p.color === 'b').length, 16);
});

test('each side has 8 pawns, 2 rooks, 2 knights, 2 bishops, 1 queen, 1 king', () => {
  const pieces = [...createStartingPosition().values()];
  const expected = { p: 8, r: 2, n: 2, b: 2, q: 1, k: 1 };
  for (const color of ['w', 'b']) {
    for (const [type, count] of Object.entries(expected)) {
      const n = pieces.filter((p) => p.color === color && p.type === type).length;
      assert.equal(n, count, `${color}${type}`);
    }
  }
});

test('the starting position is a fresh copy each time', () => {
  const a = createStartingPosition();
  a.delete('e2');
  assert.ok(createStartingPosition().has('e2'));
});

test('display has 8 rows of 8 squares', () => {
  const rows = displayRows();
  assert.equal(rows.length, 8);
  for (const row of rows) assert.equal(row.length, 8);
});

test('White is at the bottom: rank 8 on top, rank 1 at the bottom, files a to h', () => {
  const rows = displayRows();
  assert.deepEqual(rows.map((r) => r[0].rank), [8, 7, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(rows[7].map((s) => s.square), ['a1', 'b1', 'c1', 'd1', 'e1', 'f1', 'g1', 'h1']);
  assert.equal(rows[0][0].square, 'a8');
});

test('square colors alternate, with a1 dark and h1 light', () => {
  assert.equal(squareColor(0, 1), 'dark');
  assert.equal(squareColor(7, 1), 'light');
  assert.equal(squareColor(7, 8), 'dark');
  const rows = displayRows();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (c < 7) assert.notEqual(rows[r][c].color, rows[r][c + 1].color, 'horizontal neighbours differ');
      if (r < 7) assert.notEqual(rows[r][c].color, rows[r + 1][c].color, 'vertical neighbours differ');
    }
  }
});

test('pieces have Unicode symbols and readable names', () => {
  assert.equal(pieceSymbol({ color: 'w', type: 'k' }), '♔');
  assert.equal(pieceSymbol({ color: 'b', type: 'p' }), '♟');
  assert.equal(pieceName({ color: 'w', type: 'n' }), 'white knight');
  const symbols = new Set([...createStartingPosition().values()].map(pieceSymbol));
  assert.equal(symbols.size, 12);
});
