// Board model for the chess game. Pure data and functions, no DOM code.

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
export const RANKS = [1, 2, 3, 4, 5, 6, 7, 8];

export const WHITE = 'w';
export const BLACK = 'b';

// Piece types: k king, q queen, r rook, b bishop, n knight, p pawn.
const BACK_RANK = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];

const SYMBOLS = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};

const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

/** Square name such as "e4" from a file index (0-7) and a rank (1-8). */
export function squareName(fileIndex, rank) {
  return `${FILES[fileIndex]}${rank}`;
}

/**
 * The standard starting position as a Map from square name ("a1") to a
 * piece { color, type }. Empty squares are not in the map.
 */
export function createStartingPosition() {
  const position = new Map();
  for (let f = 0; f < 8; f++) {
    position.set(squareName(f, 1), { color: WHITE, type: BACK_RANK[f] });
    position.set(squareName(f, 2), { color: WHITE, type: 'p' });
    position.set(squareName(f, 7), { color: BLACK, type: 'p' });
    position.set(squareName(f, 8), { color: BLACK, type: BACK_RANK[f] });
  }
  return position;
}

/** "light" or "dark". a1 is dark, h1 is light. */
export function squareColor(fileIndex, rank) {
  return (fileIndex + rank) % 2 === 0 ? 'light' : 'dark';
}

/**
 * Squares in display order with White at the bottom: one array per row,
 * top row (rank 8) first, each row from file a to file h.
 */
export function displayRows() {
  const rows = [];
  for (let rank = 8; rank >= 1; rank--) {
    const row = [];
    for (let f = 0; f < 8; f++) {
      row.push({ square: squareName(f, rank), file: FILES[f], rank, color: squareColor(f, rank) });
    }
    rows.push(row);
  }
  return rows;
}

/** Unicode symbol for a piece, e.g. "♔" for a white king. */
export function pieceSymbol(piece) {
  return SYMBOLS[piece.color][piece.type];
}

/** Readable name for a piece, e.g. "white king". */
export function pieceName(piece) {
  return `${piece.color === WHITE ? 'white' : 'black'} ${NAMES[piece.type]}`;
}
