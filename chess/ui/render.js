import { createStartingPosition, displayRows, pieceSymbol, pieceName } from '../src/board.js';

/** Draw the board for a position into a container element. */
export function renderBoard(container, position) {
  container.replaceChildren();
  for (const row of displayRows()) {
    for (const sq of row) {
      const cell = document.createElement('div');
      cell.className = `square ${sq.color}`;
      cell.dataset.square = sq.square;
      cell.setAttribute('role', 'gridcell');

      const piece = position.get(sq.square);
      if (piece) {
        const span = document.createElement('span');
        span.className = `piece ${piece.color === 'w' ? 'white' : 'black'}`;
        span.textContent = pieceSymbol(piece);
        cell.append(span);
        cell.setAttribute('aria-label', `${sq.square}, ${pieceName(piece)}`);
      } else {
        cell.setAttribute('aria-label', `${sq.square}, empty`);
      }
      container.append(cell);
    }
  }
}

renderBoard(document.getElementById('board'), createStartingPosition());
