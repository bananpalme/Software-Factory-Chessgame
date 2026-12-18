// Chess rules: legal moves, check, checkmate and stalemate, including
// castling, en passant and promotion. Pure data and functions, no DOM code.
//
// A rules state is { position, turn, castling, enPassant }:
// - position: Map from square name ("e4") to a piece { color, type }.
// - turn: 'w' or 'b', the side to move.
// - castling: { wK, wQ, bK, bQ } booleans, true while that castling right
//   still exists (king and that rook have not moved, the rook not captured).
// - enPassant: the square a pawn skipped over with a two-square move on the
//   previous turn ("e3"), or null. Only then can it be captured en passant.
// States are never changed; applyMove returns a new one.

import { WHITE, BLACK, FILES, createStartingPosition } from './board.js';

export const PROMOTION_TYPES = ['q', 'r', 'b', 'n'];

const KNIGHT_STEPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_STEPS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ROOK_DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

function opponent(color) {
  return color === WHITE ? BLACK : WHITE;
}

/** [fileIndex 0-7, rank 1-8] for a square name, e.g. "e4" -> [4, 4]. */
function coords(square) {
  return [FILES.indexOf(square[0]), Number(square.slice(1))];
}

/** Square name for coordinates, or null if off the board. */
function toSquare(f, r) {
  if (f < 0 || f > 7 || r < 1 || r > 8) return null;
  return `${FILES[f]}${r}`;
}

/**
 * A rules state. Defaults to the standard starting position with White to
 * move and all castling rights. Pass options to set up other positions.
 */
export function createState(
  position = createStartingPosition(),
  {
    turn = WHITE,
    castling = { wK: true, wQ: true, bK: true, bQ: true },
    enPassant = null,
  } = {},
) {
  return { position: new Map(position), turn, castling: { ...castling }, enPassant };
}

/** True if any piece of `byColor` attacks `square` in `position`. */
export function isSquareAttacked(position, square, byColor) {
  const [f, r] = coords(square);
  const has = (sq, types) => {
    if (!sq) return false;
    const p = position.get(sq);
    return Boolean(p && p.color === byColor && types.includes(p.type));
  };

  // Pawns attack diagonally forward, so look one rank "behind" the square.
  const pawnRank = byColor === WHITE ? r - 1 : r + 1;
  if (has(toSquare(f - 1, pawnRank), 'p') || has(toSquare(f + 1, pawnRank), 'p')) return true;

  for (const [df, dr] of KNIGHT_STEPS) if (has(toSquare(f + df, r + dr), 'n')) return true;
  for (const [df, dr] of KING_STEPS) if (has(toSquare(f + df, r + dr), 'k')) return true;

  const slides = [[ROOK_DIRS, 'rq'], [BISHOP_DIRS, 'bq']];
  for (const [dirs, types] of slides) {
    for (const [df, dr] of dirs) {
      let sq = toSquare(f + df, r + dr);
      let step = 1;
      while (sq) {
        const p = position.get(sq);
        if (p) {
          if (p.color === byColor && types.includes(p.type)) return true;
          break;
        }
        step++;
        sq = toSquare(f + df * step, r + dr * step);
      }
    }
  }
  return false;
}

/** Square of the king of `color`, or null if there is none. */
export function findKing(position, color) {
  for (const [sq, p] of position) if (p.color === color && p.type === 'k') return sq;
  return null;
}

/** True if the king of `color` (default: the side to move) is in check. */
export function isInCheck(state, color = state.turn) {
  const king = findKing(state.position, color);
  return king ? isSquareAttacked(state.position, king, opponent(color)) : false;
}

/**
 * Moves the piece on `from` could make by its movement pattern, ignoring
 * whether they leave its own king in check. Castling is checked fully here
 * (the king may not castle out of, through or into check).
 */
function pseudoMoves(state, from) {
  const { position } = state;
  const piece = position.get(from);
  if (!piece) return [];
  const [f, r] = coords(from);
  const moves = [];
  const enemy = opponent(piece.color);

  const add = (to, extra = {}) => moves.push({ from, to, ...extra });
  const canLand = (sq) => {
    const p = position.get(sq);
    return !p || p.color === enemy;
  };

  switch (piece.type) {
    case 'p': {
      const dir = piece.color === WHITE ? 1 : -1;
      const startRank = piece.color === WHITE ? 2 : 7;
      const lastRank = piece.color === WHITE ? 8 : 1;
      const addPawn = (to, extra = {}) => {
        if (coords(to)[1] === lastRank) {
          for (const promotion of PROMOTION_TYPES) add(to, { ...extra, promotion });
        } else {
          add(to, extra);
        }
      };
      const one = toSquare(f, r + dir);
      if (one && !position.has(one)) {
        addPawn(one);
        const two = toSquare(f, r + 2 * dir);
        if (r === startRank && two && !position.has(two)) add(two);
      }
      for (const df of [-1, 1]) {
        const sq = toSquare(f + df, r + dir);
        if (!sq) continue;
        const target = position.get(sq);
        if (target && target.color === enemy) addPawn(sq);
        else if (!target && sq === state.enPassant) add(sq, { enPassant: true });
      }
      break;
    }
    case 'n':
    case 'k': {
      const steps = piece.type === 'n' ? KNIGHT_STEPS : KING_STEPS;
      for (const [df, dr] of steps) {
        const sq = toSquare(f + df, r + dr);
        if (sq && canLand(sq)) add(sq);
      }
      if (piece.type === 'k') moves.push(...castlingMoves(state, from, piece.color));
      break;
    }
    default: {
      const dirs = piece.type === 'r' ? ROOK_DIRS : piece.type === 'b' ? BISHOP_DIRS : [...ROOK_DIRS, ...BISHOP_DIRS];
      for (const [df, dr] of dirs) {
        for (let step = 1; ; step++) {
          const sq = toSquare(f + df * step, r + dr * step);
          if (!sq) break;
          const p = position.get(sq);
          if (!p) add(sq);
          else {
            if (p.color === enemy) add(sq);
            break;
          }
        }
      }
    }
  }
  return moves;
}

function castlingMoves(state, from, color) {
  const rank = color === WHITE ? 1 : 8;
  if (from !== `e${rank}`) return [];
  const { position, castling } = state;
  const enemy = opponent(color);
  if (isSquareAttacked(position, from, enemy)) return [];

  const moves = [];
  const sides = [
    // right key, rook file, squares that must be empty, squares the king crosses, king target
    [`${color}K`, 'h', ['f', 'g'], ['f', 'g'], 'g'],
    [`${color}Q`, 'a', ['b', 'c', 'd'], ['d', 'c'], 'c'],
  ];
  for (const [right, rookFile, empty, crossed, target] of sides) {
    if (!castling[right]) continue;
    const rook = position.get(`${rookFile}${rank}`);
    if (!rook || rook.color !== color || rook.type !== 'r') continue;
    if (empty.some((file) => position.has(`${file}${rank}`))) continue;
    if (crossed.some((file) => isSquareAttacked(position, `${file}${rank}`, enemy))) continue;
    moves.push({ from, to: `${target}${rank}`, castle: right[1] });
  }
  return moves;
}

/** The position after a move, without updating turn or rights. */
function movedPosition(position, move) {
  const next = new Map(position);
  const piece = next.get(move.from);
  next.delete(move.from);
  if (move.enPassant) {
    // The captured pawn stands beside the moving pawn, on the destination file.
    next.delete(`${move.to[0]}${move.from.slice(1)}`);
  }
  if (move.castle) {
    const rank = move.from.slice(1);
    const [rookFrom, rookTo] = move.castle === 'K' ? ['h', 'f'] : ['a', 'd'];
    next.set(`${rookTo}${rank}`, next.get(`${rookFrom}${rank}`));
    next.delete(`${rookFrom}${rank}`);
  }
  next.set(move.to, move.promotion ? { color: piece.color, type: move.promotion } : piece);
  return next;
}

/**
 * Legal moves for the piece on `from`, as objects
 * { from, to, promotion?, castle?, enPassant? }. Empty if the square is
 * empty or holds a piece of the side not to move. A pawn move to the last
 * rank appears once per promotion choice (q, r, b, n).
 */
export function legalMoves(state, from) {
  const piece = state.position.get(from);
  if (!piece || piece.color !== state.turn) return [];
  return pseudoMoves(state, from).filter((m) => {
    const after = movedPosition(state.position, m);
    const king = findKing(after, piece.color);
    return !king || !isSquareAttacked(after, king, opponent(piece.color));
  });
}

/** All legal moves for the side to move. */
export function allLegalMoves(state) {
  const moves = [];
  for (const [sq, p] of state.position) {
    if (p.color === state.turn) moves.push(...legalMoves(state, sq));
  }
  return moves;
}

/** Distinct destination squares of the piece on `from`, sorted. */
export function legalDestinations(state, from) {
  return [...new Set(legalMoves(state, from).map((m) => m.to))].sort();
}

/**
 * Play a move and return the new state, or null if it is not legal.
 * A pawn reaching the last rank needs `promotion`: 'q', 'r', 'b' or 'n'.
 */
export function applyMove(state, from, to, promotion) {
  const move = legalMoves(state, from).find(
    (m) => m.to === to && (!m.promotion || m.promotion === promotion),
  );
  if (!move) return null;

  const piece = state.position.get(from);
  const position = movedPosition(state.position, move);

  const castling = { ...state.castling };
  if (piece.type === 'k') {
    castling[`${piece.color}K`] = false;
    castling[`${piece.color}Q`] = false;
  }
  // A rook leaving or being captured on its corner loses that right.
  const corners = { a1: 'wQ', h1: 'wK', a8: 'bQ', h8: 'bK' };
  if (corners[from]) castling[corners[from]] = false;
  if (corners[to]) castling[corners[to]] = false;

  let enPassant = null;
  const [, fromRank] = coords(from);
  const [toFile, toRank] = coords(to);
  if (piece.type === 'p' && Math.abs(toRank - fromRank) === 2) {
    enPassant = toSquare(toFile, (fromRank + toRank) / 2);
  }

  return { position, turn: opponent(state.turn), castling, enPassant };
}

/** True if the side to move is in check and has no legal move. */
export function isCheckmate(state) {
  return isInCheck(state) && allLegalMoves(state).length === 0;
}

/** True if the side to move is not in check but has no legal move. */
export function isStalemate(state) {
  return !isInCheck(state) && allLegalMoves(state).length === 0;
}

/** 'checkmate', 'stalemate', 'check' or 'playing', for the side to move. */
export function gameStatus(state) {
  const check = isInCheck(state);
  const noMoves = allLegalMoves(state).length === 0;
  if (noMoves) return check ? 'checkmate' : 'stalemate';
  return check ? 'check' : 'playing';
}
