/**
 * Pure rules for re-wiring an existing stair link (no Foundry calls; tested in
 * test/link-rules.test.mjs). A re-wire must keep what the GM set on purpose:
 * which way the stair leads, which end is the entrance, and a hand-hidden end.
 */

/**
 * The link's ends with the entrance first, the rest in their given order. Scene
 * order is creation order, which is not always entrance-first after an adopt
 * or an add.
 *
 * @template T
 * @param {T[]} entries
 * @param {(entry: T) => object|null} flagOf  The portal flag of an entry.
 * @returns {T[]}
 */
export function entranceFirst(entries, flagOf) {
  const list = [...(entries ?? [])];
  const i = list.findIndex((e) => flagOf(e)?.role === "entrance");
  if (i > 0) list.unshift(...list.splice(i, 1));
  return list;
}

/**
 * Whether an existing link leads back. The flag says so for links made since
 * it was stored; an older link is read from its ends: it is two-way when every
 * end but the entrance has a teleport of its own. A trap never leads back.
 *
 * @param {{flag: object|null, behaviorTypes: string[]}[]} ends  Entrance first.
 * @returns {boolean}
 */
export function linkLeadsBack(ends) {
  const list = ends ?? [];
  const flag = list[0]?.flag ?? {};
  if (flag.mode === "trap") return false;
  if (typeof flag.twoWay === "boolean") return flag.twoWay;
  const rest = list.slice(1);
  if (!rest.length) return true;
  return rest.every((e) => (e.behaviorTypes ?? []).includes("teleportToken"));
}

/**
 * The `hidden` change, if any, for one end when a link is re-wired. A trap's
 * entrance is always hidden; an end that stops being a trap's entrance is shown
 * again, since the trap was why it was hidden. Every other end keeps whatever
 * the GM set.
 *
 * @param {object} p
 * @param {string} p.mode          The link's new mode.
 * @param {boolean} p.isEntrance   This end is the new entrance.
 * @param {object|null} p.previous This end's flag before the re-wire.
 * @returns {{hidden?: boolean}}
 */
export function hiddenChange({ mode, isEntrance, previous }) {
  if (mode === "trap" && isEntrance) return { hidden: true };
  if (previous?.mode === "trap" && previous?.role === "entrance") return { hidden: false };
  return {};
}
