import { displayRows, pieceSymbol, pieceName } from '../src/board.js';
import { createGame, clickSquare } from '../src/game.js';

/**
 * Draw the board for a position into a container element.
 * `selected` is the square name of the selected piece, if any.
 */
export function renderBoard(container, position, selected = null) {
  container.replaceChildren();
  for (const row of displayRows()) {
    for (const sq of row) {
      const cell = document.createElement('div');
      cell.className = `square ${sq.color}`;
      if (sq.square === selected) cell.classList.add('selected');
      cell.dataset.square = sq.square;
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-selected', String(sq.square === selected));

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

/** Start an interactive game in the board element, with a turn line in `statusEl`. */
export function startGame(boardEl, statusEl) {
  let game = createGame();

  function draw() {
    renderBoard(boardEl, game.position, game.selected);
    statusEl.textContent = `${game.turn === 'w' ? 'White' : 'Black'} to move`;
  }

  boardEl.addEventListener('click', (event) => {
    const cell = event.target.closest('[data-square]');
    if (!cell) return;
    game = clickSquare(game, cell.dataset.square);
    draw();
  });

  draw();
}

startGame(document.getElementById('board'), document.getElementById('status'));
