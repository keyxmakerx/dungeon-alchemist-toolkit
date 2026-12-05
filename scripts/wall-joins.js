/**
 * Close the small gaps Dungeon Alchemist leaves between wall ends (pure;
 * tested in test/wall-joins.test.mjs).
 *
 * Exports often have corners where two walls stop a pixel or a few short of
 * each other. Foundry treats that as an opening, so light and sight leak
 * through. Ends closer than the tolerance are moved onto one shared point.
 * The point most walls already share wins, so a corner that is right is never
 * moved, and no wall end moves further than the tolerance. The two ends of
 * one wall are never joined, so no wall shrinks to nothing.
 */

const isWall = (w) => Array.isArray(w?.c) && w.c.length === 4 && w.c.every(Number.isFinite);

/**
 * How far apart two ends can be and still be one corner: an eighth of a grid
 * square, at most 10 px. Well under a door's width, so real openings stay open.
 *
 * @param {number} gridSize  Pixels per grid square.
 * @returns {number}
 */
export function joinTolerance(gridSize) {
  const g = Number.isFinite(gridSize) && gridSize > 0 ? gridSize : 100;
  return Math.min(g / 8, 10);
}

/**
 * The walls with near-touching ends joined. Entries that aren't walls are
 * passed through untouched for the importer's own checks to skip.
 *
 * @param {object[]} walls     Dungeon Alchemist walls (`c: [x0, y0, x1, y1]`).
 * @param {number} tolerance   Largest gap closed, in pixels.
 * @returns {{walls: object[], joined: number}}  New wall objects, and how many ends moved.
 */
export function joinWallEnds(walls, tolerance) {
  const list = Array.isArray(walls) ? walls : [];
  if (!(tolerance > 0)) return { walls: list, joined: 0 };

  // Every end of every real wall, with how many ends sit exactly on that point.
  const ends = [];
  const exact = new Map();
  list.forEach((w, wi) => {
    if (!isWall(w)) return;
    for (const side of [0, 1]) {
      const x = w.c[side * 2], y = w.c[side * 2 + 1];
      ends.push({ wi, side, x, y });
      const key = `${x},${y}`;
      exact.set(key, (exact.get(key) ?? 0) + 1);
    }
  });

  // Most-shared points first, so they become the corners others snap to.
  const order = ends
    .map((e, i) => ({ e, i, n: exact.get(`${e.x},${e.y}`) }))
    .sort((a, b) => b.n - a.n || a.i - b.i);
  // Ends bucketed by a tolerance-sized grid, so each corner only looks at its
  // neighbouring cells: a floor with thousands of walls stays quick.
  const cell = (v) => Math.floor(v / tolerance);
  const buckets = new Map();
  ends.forEach((e, j) => {
    const key = `${cell(e.x)},${cell(e.y)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(j);
  });
  const near = (e) => {
    const out = [];
    const cx = cell(e.x), cy = cell(e.y);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) out.push(...(buckets.get(`${cx + dx},${cy + dy}`) ?? []));
    return out.sort((a, b) => a - b);
  };

  const target = new Map();   // end index -> {x, y}
  for (const { e, i } of order) {
    if (target.has(i)) continue;
    target.set(i, { x: e.x, y: e.y });
    const walls = new Set([e.wi]);
    for (const j of near(e)) {
      if (target.has(j)) continue;
      const o = ends[j];
      if (walls.has(o.wi)) continue;
      if (Math.hypot(o.x - e.x, o.y - e.y) <= tolerance) {
        target.set(j, { x: e.x, y: e.y });
        walls.add(o.wi);
      }
    }
  }

  const out = list.map((w) => (isWall(w) ? { ...w, c: [...w.c] } : w));
  const moved = new Map();   // wall index -> ends moved
  ends.forEach((e, i) => {
    const p = target.get(i);
    if (!p || (p.x === e.x && p.y === e.y)) return;
    out[e.wi].c[e.side * 2] = p.x;
    out[e.wi].c[e.side * 2 + 1] = p.y;
    moved.set(e.wi, (moved.get(e.wi) ?? 0) + 1);
  });
  // A wall shorter than the gap could end up with both ends on one point,
  // which Foundry can't hold; such a wall keeps its own ends.
  let joined = 0;
  for (const [wi, n] of moved) {
    const c = out[wi].c;
    if (c[0] === c[2] && c[1] === c[3]) out[wi] = { ...list[wi], c: [...list[wi].c] };
    else joined += n;
  }
  return { walls: out, joined };
}
