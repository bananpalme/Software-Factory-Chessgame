import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createState,
  legalMoves,
  legalDestinations,
  allLegalMoves,
  applyMove,
  isInCheck,
  isSquareAttacked,
  isCheckmate,
  isStalemate,
  gameStatus,
} from '../src/rules.js';

const NO_CASTLING = { wK: false, wQ: false, bK: false, bQ: false };

/** Build a state from { e1: 'wk', ... } with optional rules options. */
function setup(pieces, options = {}) {
  const position = new Map(
    Object.entries(pieces).map(([sq, code]) => [sq, { color: code[0], type: code[1] }]),
  );
  return createState(position, { castling: NO_CASTLING, ...options });
}

/** Play moves given as "e2e4" or "e7e8q", asserting each is legal. */
function play(state, ...moves) {
  return moves.reduce((s, m) => {
    const next = applyMove(s, m.slice(0, 2), m.slice(2, 4), m[4]);
    assert.ok(next, `move ${m} should be legal`);
    return next;
  }, state);
}

function at(state, square) {
  const p = state.position.get(square);
  return p ? `${p.color}${p.type}` : undefined;
}

// --- Piece movement -------------------------------------------------------

test('from the start, the e2 pawn can move to e3 or e4', () => {
  assert.deepEqual(legalDestinations(createState(), 'e2'), ['e3', 'e4']);
});

test('the starting position has 20 legal moves for White', () => {
  assert.equal(allLegalMoves(createState()).length, 20);
});

test('pawns: one step forward, two from the start rank only, blocked by any piece', () => {
  const s = setup({ e1: 'wk', e8: 'bk', a3: 'wp', b2: 'wp', b3: 'wn', c2: 'wp', c4: 'bp' });
  assert.deepEqual(legalDestinations(s, 'a3'), ['a4']);
  assert.deepEqual(legalDestinations(s, 'b2'), [], 'blocked pawn has no move');
  assert.deepEqual(legalDestinations(s, 'c2'), ['c3'], 'two-step blocked on c4');
});

test('pawns capture diagonally forward only, and black pawns move down', () => {
  const s = setup({ e1: 'wk', e8: 'bk', d4: 'wp', c5: 'bp', e5: 'wn', d5: 'bp' });
  assert.deepEqual(legalDestinations(s, 'd4'), ['c5'], 'own piece on e5 cannot be captured');
  const black = setup({ e1: 'wk', e8: 'bk', d7: 'bp', c6: 'wp' }, { turn: 'b' });
  assert.deepEqual(legalDestinations(black, 'd7'), ['c6', 'd5', 'd6']);
});

test('knights jump in an L, also over pieces', () => {
  assert.deepEqual(legalDestinations(createState(), 'g1'), ['f3', 'h3']);
  const s = setup({ a1: 'wk', h8: 'bk', d4: 'wn', e6: 'bp', c6: 'wp' });
  assert.deepEqual(legalDestinations(s, 'd4'), ['b3', 'b5', 'c2', 'e2', 'e6', 'f3', 'f5']);
});

test('bishops slide diagonally until blocked, capturing the first enemy', () => {
  const s = setup({ a1: 'wk', h8: 'bk', c1: 'wb', e3: 'bp', b2: 'wp' });
  assert.deepEqual(legalDestinations(s, 'c1'), ['d2', 'e3']);
});

test('rooks slide along ranks and files until blocked', () => {
  const s = setup({ h1: 'wk', h8: 'bk', a1: 'wr', a4: 'bp', c1: 'wn' });
  assert.deepEqual(legalDestinations(s, 'a1'), ['a2', 'a3', 'a4', 'b1']);
});

test('queens combine rook and bishop moves', () => {
  const s = setup({ h1: 'wk', h7: 'bk', d4: 'wq' });
  assert.equal(legalDestinations(s, 'd4').length, 27);
  assert.equal(legalDestinations(createState(), 'd1').length, 0, 'boxed in at the start');
});

test('kings move one square and may not step into an attacked square', () => {
  const s = setup({ e4: 'wk', h8: 'bk', d8: 'br' });
  // d-file is attacked by the rook.
  assert.deepEqual(legalDestinations(s, 'e4'), ['e3', 'e5', 'f3', 'f4', 'f5']);
});

test('a king cannot capture a defended piece', () => {
  const s = setup({ e1: 'wk', h8: 'bk', e2: 'bq', e5: 'br' });
  assert.deepEqual(legalDestinations(s, 'e1'), []);
  assert.equal(isCheckmate(s), true);
});

test('only the side to move has legal moves', () => {
  assert.deepEqual(legalMoves(createState(), 'e7'), []);
  assert.deepEqual(legalMoves(createState(), 'e4'), [], 'empty square');
  assert.equal(applyMove(createState(), 'e7', 'e5'), null);
});

test('a capture removes the captured piece', () => {
  const s = play(createState(), 'e2e4', 'd7d5', 'e4d5');
  assert.equal(at(s, 'd5'), 'wp');
  assert.equal(s.position.size, 31);
});

test('illegal destinations are rejected and the old state is unchanged', () => {
  const s = createState();
  assert.equal(applyMove(s, 'e2', 'e5'), null);
  assert.equal(applyMove(s, 'a1', 'a5'), null, 'rook cannot jump its own pawn');
  play(s, 'e2e4');
  assert.equal(at(s, 'e2'), 'wp');
  assert.equal(s.turn, 'w');
});

// --- King safety ----------------------------------------------------------

test('a pinned piece cannot move off the pin line', () => {
  const s = setup({ e1: 'wk', e2: 'wn', e8: 'br', a8: 'bk' });
  assert.deepEqual(legalDestinations(s, 'e2'), []);
  assert.equal(applyMove(s, 'e2', 'c3'), null);
});

test('a pinned rook can still move along the pin line and capture the pinner', () => {
  const s = setup({ e1: 'wk', e2: 'wr', e8: 'br', a8: 'bk' });
  assert.deepEqual(legalDestinations(s, 'e2'), ['e3', 'e4', 'e5', 'e6', 'e7', 'e8']);
});

test('in check, only moves that end the check are legal', () => {
  const s = setup({ e1: 'wk', a2: 'wr', h1: 'wn', e8: 'br', a8: 'bk' });
  assert.equal(isInCheck(s), true);
  assert.deepEqual(legalDestinations(s, 'a2'), ['e2'], 'rook can only block');
  assert.deepEqual(legalDestinations(s, 'h1'), [], 'knight cannot help');
  const kingMoves = legalDestinations(s, 'e1');
  assert.ok(!kingMoves.includes('e2'), 'king may not stay on the e-file');
});

test('isSquareAttacked sees each piece type and is blocked by pieces in between', () => {
  const s = setup({ a1: 'wk', h8: 'bk', d4: 'bp', b1: 'bn', h4: 'br', e4: 'wp' });
  assert.equal(isSquareAttacked(s.position, 'e3', 'b'), true, 'black pawn attacks down');
  assert.equal(isSquareAttacked(s.position, 'd2', 'b'), true, 'knight on b1');
  assert.equal(isSquareAttacked(s.position, 'd3', 'b'), false, 'nothing attacks d3');
  assert.equal(isSquareAttacked(s.position, 'f4', 'b'), true, 'rook along rank');
  assert.equal(isSquareAttacked(s.position, 'd4', 'b'), false, 'rook blocked by e4');
  assert.equal(isSquareAttacked(s.position, 'g8', 'b'), true, 'king next to it');
});

// --- Check, checkmate, stalemate ------------------------------------------

test('check is detected', () => {
  const s = play(createState(), 'e2e4', 'f7f6', 'd1h5');
  assert.equal(isInCheck(s), true);
  assert.equal(gameStatus(s), 'check');
  assert.equal(isCheckmate(s), false);
});

test("after 1. f3 e5 2. g4 Qh4#, White is checkmated", () => {
  const s = play(createState(), 'f2f3', 'e7e5', 'g2g4', 'd8h4');
  assert.equal(s.turn, 'w');
  assert.equal(isInCheck(s), true);
  assert.equal(isCheckmate(s), true);
  assert.equal(isStalemate(s), false);
  assert.equal(gameStatus(s), 'checkmate');
  assert.equal(allLegalMoves(s).length, 0);
});

test('black king h8, white king f7, white queen g6, Black to move: stalemate', () => {
  const s = setup({ h8: 'bk', f7: 'wk', g6: 'wq' }, { turn: 'b' });
  assert.equal(isInCheck(s), false);
  assert.equal(isStalemate(s), true);
  assert.equal(isCheckmate(s), false);
  assert.equal(gameStatus(s), 'stalemate');
});

test('the starting position is neither check, checkmate nor stalemate', () => {
  assert.equal(gameStatus(createState()), 'playing');
});

// --- Castling -------------------------------------------------------------

const CASTLE_READY = { e1: 'wk', h1: 'wr', a1: 'wr', e8: 'bk', h8: 'br', a8: 'br' };
const ALL_RIGHTS = { castling: { wK: true, wQ: true, bK: true, bQ: true } };

test('castling both ways moves king and rook', () => {
  const s = setup(CASTLE_READY, ALL_RIGHTS);
  assert.ok(legalDestinations(s, 'e1').includes('g1'));
  assert.ok(legalDestinations(s, 'e1').includes('c1'));
  const short = play(s, 'e1g1');
  assert.equal(at(short, 'g1'), 'wk');
  assert.equal(at(short, 'f1'), 'wr');
  assert.equal(at(short, 'h1'), undefined);
  const long = play(s, 'e1c1');
  assert.equal(at(long, 'c1'), 'wk');
  assert.equal(at(long, 'd1'), 'wr');
  assert.equal(at(long, 'a1'), undefined);
  // The rook on d1 now attacks d8, so Black may not castle long, only short.
  assert.equal(applyMove(long, 'e8', 'c8'), null);
  const black = play(long, 'e8g8');
  assert.equal(at(black, 'g8'), 'bk');
  assert.equal(at(black, 'f8'), 'br');
});

test('castling works from the real game after clearing the back rank', () => {
  const s = play(createState(), 'e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1g1');
  assert.equal(at(s, 'g1'), 'wk');
  assert.equal(at(s, 'f1'), 'wr');
});

test('castling is rejected when a square between is occupied', () => {
  const s = setup({ ...CASTLE_READY, b1: 'wn' }, ALL_RIGHTS);
  assert.equal(applyMove(s, 'e1', 'c1'), null);
  assert.ok(applyMove(s, 'e1', 'g1'));
});

test('castling is rejected out of check, through check or into check', () => {
  const inCheck = setup({ ...CASTLE_READY, e5: 'br' }, ALL_RIGHTS);
  assert.equal(applyMove(inCheck, 'e1', 'g1'), null);
  assert.equal(applyMove(inCheck, 'e1', 'c1'), null);

  const through = setup({ ...CASTLE_READY, f5: 'br', d5: 'br' }, ALL_RIGHTS);
  assert.equal(applyMove(through, 'e1', 'g1'), null, 'f1 attacked');
  assert.equal(applyMove(through, 'e1', 'c1'), null, 'd1 attacked');

  const into = setup({ ...CASTLE_READY, g5: 'br', c5: 'br' }, ALL_RIGHTS);
  assert.equal(applyMove(into, 'e1', 'g1'), null, 'g1 attacked');
  assert.equal(applyMove(into, 'e1', 'c1'), null, 'c1 attacked');
});

test('queenside castling is allowed when only b1 is attacked', () => {
  const s = setup({ ...CASTLE_READY, b5: 'br' }, ALL_RIGHTS);
  assert.ok(applyMove(s, 'e1', 'c1'));
});

test('castling is lost after the king moves, even if it moves back', () => {
  const s = play(setup(CASTLE_READY, ALL_RIGHTS), 'e1e2', 'e8e7', 'e2e1', 'e7e8');
  assert.equal(applyMove(s, 'e1', 'g1'), null);
  assert.equal(applyMove(s, 'e1', 'c1'), null);
});

test('castling on one side is lost after that rook moves', () => {
  const s = play(setup(CASTLE_READY, ALL_RIGHTS), 'h1h2', 'e8e7', 'h2h1', 'e7e8');
  assert.equal(applyMove(s, 'e1', 'g1'), null);
  assert.ok(applyMove(s, 'e1', 'c1'));
});

test('castling on one side is lost after that rook is captured', () => {
  const s = play(setup({ ...CASTLE_READY, b7: 'bb' }, ALL_RIGHTS), 'e1d2', 'b7h1');
  assert.equal(s.castling.wK, false);
  assert.equal(s.castling.bK, true);
});

test('castling is rejected without the right', () => {
  const s = setup(CASTLE_READY);
  assert.equal(applyMove(s, 'e1', 'g1'), null);
});

// --- En passant -----------------------------------------------------------

test('en passant captures a pawn that just moved two squares', () => {
  const s = play(createState(), 'e2e4', 'a7a6', 'e4e5', 'd7d5');
  assert.equal(s.enPassant, 'd6');
  assert.ok(legalDestinations(s, 'e5').includes('d6'));
  const after = play(s, 'e5d6');
  assert.equal(at(after, 'd6'), 'wp');
  assert.equal(at(after, 'd5'), undefined, 'captured pawn removed');
  assert.equal(after.position.size, 31);
});

test('black can capture en passant too', () => {
  const s = play(createState(), 'a2a3', 'd7d5', 'a3a4', 'd5d4', 'e2e4');
  const after = play(s, 'd4e3');
  assert.equal(at(after, 'e3'), 'bp');
  assert.equal(at(after, 'e4'), undefined);
});

test('en passant is only possible on the very next move', () => {
  const s = play(createState(), 'e2e4', 'a7a6', 'e4e5', 'd7d5', 'h2h3', 'h7h6');
  assert.equal(s.enPassant, null);
  assert.equal(applyMove(s, 'e5', 'd6'), null);
});

test('en passant is not allowed after a one-square pawn move', () => {
  const s = play(createState(), 'e2e4', 'd7d6', 'e4e5', 'd6d5');
  assert.equal(applyMove(s, 'e5', 'd6'), null);
});

test('en passant is rejected when it would expose the own king', () => {
  // King on a5, pawns b5 (white) and c5 (black), rook on h5: taking en passant
  // removes both pawns from the rank and leaves the king in check.
  const s = setup({ a5: 'wk', b5: 'wp', c5: 'bp', h5: 'br', h8: 'bk' }, { enPassant: 'c6' });
  assert.ok(!legalDestinations(s, 'b5').includes('c6'));
  assert.deepEqual(legalDestinations(s, 'b5'), ['b6']);
});

// --- Promotion ------------------------------------------------------------

test('a pawn reaching the last rank can promote to queen, rook, bishop or knight', () => {
  const s = setup({ a1: 'wk', h8: 'bk', b7: 'wp' });
  const promos = legalMoves(s, 'b7').map((m) => m.promotion).sort();
  assert.deepEqual(promos, ['b', 'n', 'q', 'r']);
  for (const type of ['q', 'r', 'b', 'n']) {
    const after = applyMove(s, 'b7', 'b8', type);
    assert.equal(at(after, 'b8'), `w${type}`);
    assert.equal(at(after, 'b7'), undefined);
  }
});

test('promotion needs a valid piece choice', () => {
  const s = setup({ a1: 'wk', h8: 'bk', b7: 'wp' });
  assert.equal(applyMove(s, 'b7', 'b8'), null);
  assert.equal(applyMove(s, 'b7', 'b8', 'k'), null);
  assert.equal(applyMove(s, 'b7', 'b8', 'p'), null);
});

test('promotion also works when capturing, and for Black', () => {
  const s = setup({ a1: 'wk', h8: 'bk', g2: 'bp', f1: 'wr' }, { turn: 'b' });
  const after = applyMove(s, 'g2', 'f1', 'n');
  assert.equal(at(after, 'f1'), 'bn');
  assert.equal(after.position.size, 3);
});

test('promotion can give checkmate', () => {
  const s = setup({ g6: 'wk', a7: 'wp', g8: 'bk' });
  const after = applyMove(s, 'a7', 'a8', 'q');
  assert.equal(isCheckmate(after), true);
  const underpromoted = applyMove(s, 'a7', 'a8', 'b');
  assert.equal(isInCheck(underpromoted), false);
});

// --- Move counts against known reference values ("perft") -----------------

function perft(state, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of allLegalMoves(state)) n += perft(applyMove(state, m.from, m.to, m.promotion), depth - 1);
  return n;
}

/** Piece placement part of a FEN string, as a setup() map. */
function fromFen(placement) {
  const pieces = {};
  placement.split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        pieces[`${'abcdefgh'[f]}${8 - i}`] = color + ch.toLowerCase();
        f++;
      }
    }
  });
  return pieces;
}

test('move counts from the start match the reference (20, 400, 8902)', () => {
  const s = createState();
  assert.equal(perft(s, 1), 20);
  assert.equal(perft(s, 2), 400);
  assert.equal(perft(s, 3), 8902);
});

test('move counts in a position full of special moves match the reference (48, 2039)', () => {
  // The well-known "Kiwipete" test position: castling, en passant, promotion and pins.
  const s = setup(fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R'), ALL_RIGHTS);
  assert.equal(perft(s, 1), 48);
  assert.equal(perft(s, 2), 2039);
});
