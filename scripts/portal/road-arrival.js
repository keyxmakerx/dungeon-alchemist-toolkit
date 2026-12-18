/**
 * Where a travelling party stands when it arrives: side by side inside the
 * arrival area, on the grid, with no two tokens on the same square. Pure (no
 * Foundry calls; tested in test/road-arrival.test.mjs).
 */

const EPS = 1e-6;

/**
 * The top-left corner of each arriving token, in map pixels.
 *
 * Squares are filled row by row from the area's top-left, larger tokens first.
 * Squares already taken by other tokens are skipped. When the area is full the
 * search widens one ring of squares at a time around it, so a big party spills
 * just outside rather than stacking up; only past `maxRings` is a token put
 * on the first square anyway, and that spot is marked `overlap`.
 *
 * @param {object} p
 * @param {{x:number, y:number, width:number, height:number}} p.area  In pixels.
 * @param {number} p.gridSize                                        Pixels per square.
 * @param {{id:string, width?:number, height?:number}[]} p.tokens     Sizes in squares.
 * @param {{x:number, y:number, width:number, height:number}[]} [p.occupied]  Taken, in pixels.
 * @param {{x:number, y:number}} [p.origin]  Where the grid lines start.
 * @param {number} [p.maxRings=12]
 * @returns {{id:string, x:number, y:number, overlap?:boolean}[]}  In the order given.
 */
export function arrivalSpots({ area, gridSize, tokens, occupied = [], origin = { x: 0, y: 0 }, maxRings = 12 }) {
  const gs = Number.isFinite(gridSize) && gridSize > 0 ? gridSize : 100;
  const ox = origin?.x ?? 0, oy = origin?.y ?? 0;
  const ax = area?.x ?? 0, ay = area?.y ?? 0;
  const aw = Math.max(0, area?.width ?? 0), ah = Math.max(0, area?.height ?? 0);

  // The whole squares inside the area; at least one, for an area smaller than a square.
  const c0 = Math.ceil((ax - ox) / gs - EPS);
  const r0 = Math.ceil((ay - oy) / gs - EPS);
  const cols = Math.max(1, Math.floor((ax + aw - ox) / gs + EPS) - c0);
  const rows = Math.max(1, Math.floor((ay + ah - oy) / gs + EPS) - r0);

  const taken = new Set();
  const key = (c, r) => `${c},${r}`;
  for (const o of occupied ?? []) {
    if (![o?.x, o?.y, o?.width, o?.height].every(Number.isFinite)) continue;
    const oc0 = Math.floor((o.x - ox) / gs + EPS), or0 = Math.floor((o.y - oy) / gs + EPS);
    const oc1 = Math.ceil((o.x + o.width - ox) / gs - EPS), or1 = Math.ceil((o.y + o.height - oy) / gs - EPS);
    for (let c = oc0; c < oc1; c++) for (let r = or0; r < or1; r++) taken.add(key(c, r));
  }

  const fits = (c, r, w, h) => {
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) if (taken.has(key(c + i, r + j))) return false;
    return true;
  };
  const take = (c, r, w, h) => {
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) taken.add(key(c + i, r + j));
  };
  // A token fits ring k when it lies inside the area grown by k squares but not
  // wholly inside the area grown by k-1, so nearer squares always win.
  const within = (c, r, w, h, k) => c >= c0 - k && r >= r0 - k && c + w <= c0 + cols + k && r + h <= r0 + rows + k;

  const list = (tokens ?? []).map((tk, i) => ({
    id: tk?.id,
    i,
    w: Math.max(1, Math.round(Number.isFinite(tk?.width) ? tk.width : 1)),
    h: Math.max(1, Math.round(Number.isFinite(tk?.height) ? tk.height : 1))
  }));
  const order = list.slice().sort((a, b) => b.w * b.h - a.w * a.h || a.i - b.i);

  const spots = new Map();
  for (const tk of order) {
    let found = null;
    for (let k = 0; k <= maxRings && !found; k++) {
      for (let r = r0 - k; r + tk.h <= r0 + rows + k && !found; r++) {
        for (let c = c0 - k; c + tk.w <= c0 + cols + k && !found; c++) {
          if (k > 0 && within(c, r, tk.w, tk.h, k - 1)) continue;
          if (fits(c, r, tk.w, tk.h)) found = { c, r };
        }
      }
    }
    if (found) {
      take(found.c, found.r, tk.w, tk.h);
      spots.set(tk.i, { id: tk.id, x: ox + found.c * gs, y: oy + found.r * gs });
    } else {
      spots.set(tk.i, { id: tk.id, x: ox + c0 * gs, y: oy + r0 * gs, overlap: true });
    }
  }
  return list.map((tk) => spots.get(tk.i));
}
