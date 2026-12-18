// Game state for two players on one machine. Pure data and functions, no DOM code.
// Chess movement rules are not checked yet: a piece may move to any square
// that does not hold a piece of its own colour. Moving onto an opponent's
// piece captures it. Turns alternate, White first.

import { WHITE, BLACK, createStartingPosition } from './board.js';

/**
 * A new game: the starting position, White to move, nothing selected.
 * Game objects are never changed; every function returns a new one.
 */
export function createGame(position = createStartingPosition()) {
  return { position: new Map(position), turn: WHITE, selected: null };
}

/** The colour whose turn is next after `color`. */
export function otherColor(color) {
  return color === WHITE ? BLACK : WHITE;
}

/** True if the square holds a piece of the player to move. */
export function canSelect(game, square) {
  const piece = game.position.get(square);
  return Boolean(piece && piece.color === game.turn);
}

/**
 * Move a piece of the player to move from `from` to `to`, without checking
 * chess movement rules. A piece on `to` belonging to the opponent is captured.
 * Returns the new game, or null if the move is not allowed: `from` does not
 * hold a piece of the player to move, or `to` is the same square or holds a
 * piece of the same colour.
 */
export function move(game, from, to) {
  if (!canSelect(game, from) || from === to) return null;
  const target = game.position.get(to);
  if (target && target.color === game.turn) return null;

  const position = new Map(game.position);
  const piece = position.get(from);
  position.delete(from);
  position.set(to, piece);
  return { position, turn: otherColor(game.turn), selected: null };
}

/**
 * Handle a click on a square and return the new game.
 * - Clicking a piece of the player to move selects it (or switches the
 *   selection to it). Clicking the selected piece again clears the selection.
 * - With a piece selected, clicking an empty square or an opponent's piece
 *   moves there (capturing the opponent's piece) and passes the turn.
 * - Any other click changes nothing.
 */
export function clickSquare(game, square) {
  if (canSelect(game, square)) {
    const selected = game.selected === square ? null : square;
    return { ...game, selected };
  }
  if (game.selected) {
    const next = move(game, game.selected, square);
    if (next) return next;
  }
  return game;
}
