/**
 * Who is waiting at a road, who makes up the party, and when it sets off.
 * Pure (no Foundry calls; tested in test/road-party.test.mjs), so every client
 * reaches the same answer from the same token positions.
 */

/**
 * A party token: one whose actor has a player owner who is logged in, and that
 * the GM hasn't hidden. The one rule for who a road waits for: a road waits for
 * the players at the table, not for an absent player's character.
 *
 * @param {{hasPlayerOwner?:boolean, hidden?:boolean, ownerOnline?:boolean}|null} token
 *        `ownerOnline`: whether a player who owns it is connected; left out, assumed so.
 * @returns {boolean}
 */
export function isPartyToken(token) {
  return !!token?.hasPlayerOwner && !token?.hidden && token?.ownerOnline !== false;
}

/**
 * The centre of a token in map pixels. Token width and height are in grid
 * squares.
 *
 * @param {{x:number, y:number, width?:number, height?:number}} doc
 * @param {number} gridSize
 * @returns {{x:number, y:number}}
 */
export function tokenCenter(doc, gridSize) {
  const gs = Number.isFinite(gridSize) && gridSize > 0 ? gridSize : 100;
  const w = Number.isFinite(doc?.width) && doc.width > 0 ? doc.width : 1;
  const h = Number.isFinite(doc?.height) && doc.height > 0 ? doc.height : 1;
  return { x: (doc?.x ?? 0) + (w * gs) / 2, y: (doc?.y ?? 0) + (h * gs) / 2 };
}

/** Turn a point about a centre by `deg` degrees backwards, into a shape's own frame. */
function unrotate(p, cx, cy, deg) {
  if (!deg) return p;
  const r = (-deg * Math.PI) / 180;
  const dx = p.x - cx, dy = p.y - cy;
  return { x: cx + dx * Math.cos(r) - dy * Math.sin(r), y: cy + dx * Math.sin(r) + dy * Math.cos(r) };
}

/**
 * Whether a point is inside one Region shape (rectangle, circle, ellipse or
 * polygon, in Foundry's shape data). An unknown shape type contains nothing.
 *
 * @param {{x:number, y:number}} p
 * @param {object} s
 * @returns {boolean}
 */
export function pointInShape(p, s) {
  if (!s || !p) return false;
  switch (s.type) {
    case "rectangle": {
      const w = s.width ?? 0, h = s.height ?? 0;
      const q = unrotate(p, s.x + w / 2, s.y + h / 2, s.rotation ?? 0);
      return q.x >= s.x && q.x <= s.x + w && q.y >= s.y && q.y <= s.y + h;
    }
    case "circle": {
      const r = s.radius ?? 0;
      return r > 0 && (p.x - s.x) ** 2 + (p.y - s.y) ** 2 <= r * r;
    }
    case "ellipse": {
      const rx = s.radiusX ?? 0, ry = s.radiusY ?? 0;
      if (!(rx > 0 && ry > 0)) return false;
      const q = unrotate(p, s.x, s.y, s.rotation ?? 0);
      return ((q.x - s.x) / rx) ** 2 + ((q.y - s.y) / ry) ** 2 <= 1;
    }
    case "polygon": {
      const pts = Array.isArray(s.points) ? s.points : [];
      let inside = false;
      for (let i = 0, j = pts.length - 2; i + 1 < pts.length; j = i, i += 2) {
        const xi = pts[i], yi = pts[i + 1], xj = pts[j], yj = pts[j + 1];
        if ((yi > p.y) !== (yj > p.y) && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }
    default:
      return false;
  }
}

/**
 * Whether a point at an elevation is inside a road area: inside some shape that
 * isn't a hole, outside every hole, and within the area's elevation range
 * (bottom included, top excluded, so a token on the floor above isn't counted;
 * a missing bound is open).
 *
 * @param {{x:number, y:number}} point
 * @param {number} elevation
 * @param {{shapes:object[], bottom?:number|null, top?:number|null}} area
 * @returns {boolean}
 */
export function insideArea(point, elevation, area) {
  const shapes = Array.isArray(area?.shapes) ? area.shapes : [];
  const e = Number.isFinite(elevation) ? elevation : 0;
  if (Number.isFinite(area?.bottom) && e < area.bottom) return false;
  if (Number.isFinite(area?.top) && e >= area.top && area.top > (area.bottom ?? -Infinity)) return false;
  let inSolid = false;
  for (const s of shapes) {
    if (!pointInShape(point, s)) continue;
    if (s.hole) return false;
    inSolid = true;
  }
  return inSolid;
}

/**
 * The state of one road: the party on the scene, who of it is waiting on the
 * road, and whether it sets off now. A token that has just arrived on this end
 * stands inside it but doesn't count while only arrivals are there, so a party
 * never bounces straight back down the road it came by. Once anyone else steps
 * on, the arrivals still standing there count as waiting too, so a player who
 * never moved off the road neither blocks the party nor is left behind.
 *
 * @param {object} p
 * @param {{id:string, party:boolean, inside:boolean}[]} p.tokens  The scene's tokens.
 * @param {string[]} [p.arrived]  Token ids that arrived here and haven't stepped off.
 * @returns {{party:string[], waiting:string[], shouldTravel:boolean}}
 */
export function roadState({ tokens, arrived = [] }) {
  const justArrived = new Set(arrived);
  const party = (tokens ?? []).filter((tk) => tk?.party).map((tk) => tk.id);
  const onRoad = (tokens ?? []).filter((tk) => tk?.party && tk.inside);
  const someoneNew = onRoad.some((tk) => !justArrived.has(tk.id));
  const waiting = someoneNew ? onRoad.map((tk) => tk.id) : [];
  return { party, waiting, shouldTravel: waiting.length > 0 && waiting.length === party.length };
}

/**
 * The "just arrived" list after tokens have moved: a token that left the area,
 * or no longer exists, is dropped. Order is kept.
 *
 * @param {string[]} arrived
 * @param {Iterable<string>} insideIds  Ids of tokens now inside the area.
 * @returns {string[]}
 */
export function keepArrived(arrived, insideIds) {
  const inside = new Set(insideIds ?? []);
  return (arrived ?? []).filter((id) => inside.has(id));
}

/**
 * Which users to bring to the destination scene: the logged-in players (never
 * a GM) who own one of the actors that travelled and aren't viewing that scene
 * already. A player who co-owns a traveller (a shared hireling, or a table
 * where everyone owns every character) stays with their own token: they are
 * moved only when their own character travelled, or when no token of theirs is
 * left behind. Everyone else stays where they are.
 *
 * @param {{id:string, active:boolean, isGM:boolean, viewedScene:string|null, owns:string[], character?:string|null, staysOwns?:number}[]} users
 *        `owns`: the travelling actor ids this user owns. `character`: their
 *        own character's actor id. `staysOwns`: how many party tokens they own
 *        that stayed on the scene the party left.
 * @param {string} destSceneId
 * @returns {string[]}
 */
export function ownersToPull(users, destSceneId) {
  return (users ?? [])
    .filter((u) => u?.active && !u.isGM && (u.owns?.length ?? 0) > 0 && u.viewedScene !== destSceneId)
    .filter((u) => (u.character && u.owns.includes(u.character)) || !(u.staysOwns > 0))
    .map((u) => u.id);
}

/**
 * Whether a token of this actor left this scene within the last `windowMs`.
 * A token that turns up on a road's arrival area is pulled to only when it
 * really came down the road, not when the GM drops it there by hand.
 *
 * @param {{actorId:string, sceneId:string, at:number}[]} log
 * @param {{actorId:string, sceneId:string, now:number, windowMs?:number}} q
 * @returns {boolean}
 */
export function recentlyLeft(log, { actorId, sceneId, now, windowMs = 10000 }) {
  if (!actorId || !sceneId) return false;
  return (log ?? []).some((e) => e.actorId === actorId && e.sceneId === sceneId && now - e.at >= 0 && now - e.at <= windowMs);
}
