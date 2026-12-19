// Pipe-connection puzzle logic shared by client & server.
// A grid of pipe cells; each cell has a type and a rotation (0..3, quarter turns).
// Cell types: 'straight' (connects 2 opposite sides), 'corner' (connects 2 adjacent sides).
// Sides: 0=N, 1=E, 2=S, 3=W. Rotation rotates the base orientation clockwise.
//
// grid: { w, h, cells: [{t, r}], inlet: {x, y, side}, outlet: {x, y, side} }
// inlet/outlet describe a port attached to the given cell on the given side
// (the port lives OUTSIDE the grid on that side).

export function baseSides(type) {
  if (type === 'straight') return [0, 2]; // N-S
  if (type === 'corner') return [0, 1]; // N-E
  return [0, 1, 2, 3];
}

export function sidesOf(cell) {
  const base = baseSides(cell.t);
  return base.map((s) => (s + cell.r) % 4);
}

const DELTA = { 0: [0, -1], 1: [1, 0], 2: [0, 1], 3: [-1, 0] };
const OPPOSITE = { 0: 2, 1: 3, 2: 0, 3: 1 };

function portMatches(port, x, y, side) {
  return port && port.x === x && port.y === y && port.side === side;
}

// A valid layout: every open side either meets a neighbour's open side or is
// exactly the inlet/outlet port; the inlet cell has its port open; BFS from the
// inlet reaches the outlet cell, which has its port open.
export function isPipesSolved(grid) {
  const { w, h, cells, inlet, outlet } = grid;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? null : cells[y * w + x]);
  if (!at(inlet.x, inlet.y) || !at(outlet.x, outlet.y)) return false;

  // 1) no leaks anywhere
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cell = at(x, y);
      for (const side of sidesOf(cell)) {
        const [dx, dy] = DELTA[side];
        const nx = x + dx;
        const ny = y + dy;
        const n = at(nx, ny);
        if (n) {
          if (!sidesOf(n).includes(OPPOSITE[side])) return false;
        } else {
          // must be an official port here
          if (!portMatches(inlet, x, y, side) && !portMatches(outlet, x, y, side)) return false;
        }
      }
    }
  }

  // 2) inlet & outlet ports must be open on their cells
  if (!sidesOf(at(inlet.x, inlet.y)).includes(inlet.side)) return false;
  if (!sidesOf(at(outlet.x, outlet.y)).includes(outlet.side)) return false;

  // 3) connectivity inlet -> outlet
  const seen = new Set([inlet.y * w + inlet.x]);
  const queue = [[inlet.x, inlet.y]];
  while (queue.length) {
    const [x, y] = queue.shift();
    if (x === outlet.x && y === outlet.y) return true;
    for (const side of sidesOf(at(x, y))) {
      const [dx, dy] = DELTA[side];
      const nx = x + dx;
      const ny = y + dy;
      const n = at(nx, ny);
      if (!n) continue;
      if (!sidesOf(n).includes(OPPOSITE[side])) continue;
      const key = ny * w + nx;
      if (!seen.has(key)) {
        seen.add(key);
        queue.push([nx, ny]);
      }
    }
  }
  return false;
}

// Rotate every cell away from a solved configuration so the puzzle starts scrambled.
export function scrambleCells(cells, rng = Math.random) {
  return cells.map((c) => {
    const shift = 1 + Math.floor(rng() * 3);
    return { t: c.t, r: (c.r + shift) % 4 };
  });
}
