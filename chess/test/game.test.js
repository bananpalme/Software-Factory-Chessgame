import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, clickSquare, move, canSelect, otherColor } from '../src/game.js';

/** Click a sequence of squares, starting from `game`. */
function clicks(game, ...squares) {
  return squares.reduce(clickSquare, game);
}

function at(game, square) {
  const p = game.position.get(square);
  return p ? `${p.color}${p.type}` : undefined;
}

test('a new game starts with White to move and nothing selected', () => {
  const game = createGame();
  assert.equal(game.turn, 'w');
  assert.equal(game.selected, null);
  assert.equal(game.position.size, 32);
});

test('clicking a piece of the player to move selects it', () => {
  const game = clickSquare(createGame(), 'e2');
  assert.equal(game.selected, 'e2');
});

test('clicking another own piece changes the selection', () => {
  const game = clicks(createGame(), 'e2', 'g1');
  assert.equal(game.selected, 'g1');
});

test('clicking the selected piece again clears the selection', () => {
  const game = clicks(createGame(), 'e2', 'e2');
  assert.equal(game.selected, null);
});

test('a player cannot select an opponent piece or an empty square', () => {
  assert.equal(clickSquare(createGame(), 'e7').selected, null);
  assert.equal(clickSquare(createGame(), 'e4').selected, null);
});

test('clicking a piece then a destination moves it', () => {
  const game = clicks(createGame(), 'e2', 'e4');
  assert.equal(at(game, 'e4'), 'wp');
  assert.equal(at(game, 'e2'), undefined);
  assert.equal(game.selected, null);
  assert.equal(game.position.size, 32);
});

test('a piece moves without checking its chess movement rules', () => {
  // A pawn jumping to e6 and a rook jumping over its own pieces to a5 are not legal chess moves.
  let game = clicks(createGame(), 'e2', 'e6');
  assert.equal(at(game, 'e6'), 'wp');
  game = clicks(game, 'b8', 'h3'); // black knight, not a knight move
  assert.equal(at(game, 'h3'), 'bn');
  game = clicks(game, 'a1', 'a5');
  assert.equal(at(game, 'a5'), 'wr');
});

test('moving onto an opponent piece captures it', () => {
  const game = clicks(createGame(), 'd1', 'd8');
  assert.equal(at(game, 'd8'), 'wq');
  assert.equal(at(game, 'd1'), undefined);
  assert.equal(game.position.size, 31);
  assert.equal([...game.position.values()].filter((p) => p.color === 'b').length, 15);
});

test('clicking an own piece while one is selected selects it instead of moving', () => {
  const game = clicks(createGame(), 'd1', 'e2');
  assert.equal(game.selected, 'e2');
  assert.equal(game.turn, 'w');
  assert.equal(at(game, 'd1'), 'wq');
  assert.equal(at(game, 'e2'), 'wp');
});

test('after White moves, White cannot move again and Black can', () => {
  const game = clicks(createGame(), 'e2', 'e4');
  assert.equal(game.turn, 'b');
  assert.equal(canSelect(game, 'd2'), false);
  assert.equal(move(game, 'd2', 'd4'), null);
  assert.equal(clicks(game, 'd2', 'd4'), game, 'White clicks change nothing');
  const after = clicks(game, 'e7', 'e5');
  assert.equal(at(after, 'e5'), 'bp');
});

test('after Black moves, White can move again and Black cannot', () => {
  const game = clicks(createGame(), 'e2', 'e4', 'e7', 'e5');
  assert.equal(game.turn, 'w');
  assert.equal(move(game, 'd7', 'd5'), null);
  const after = clicks(game, 'g1', 'f3');
  assert.equal(at(after, 'f3'), 'wn');
  assert.equal(after.turn, 'b');
});

test('move rejects an empty source, the same square, and an own-piece destination', () => {
  const game = createGame();
  assert.equal(move(game, 'e4', 'e5'), null);
  assert.equal(move(game, 'e2', 'e2'), null);
  assert.equal(move(game, 'd1', 'e1'), null);
});

test('moves do not change the earlier game', () => {
  const game = createGame();
  clicks(game, 'e2', 'e4');
  assert.equal(at(game, 'e2'), 'wp');
  assert.equal(game.turn, 'w');
});

test('otherColor swaps White and Black', () => {
  assert.equal(otherColor('w'), 'b');
  assert.equal(otherColor('b'), 'w');
});
