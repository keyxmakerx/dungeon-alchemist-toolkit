/**
 * Linking an adopted legacy stair must drop its "change level" behavior (or a
 * token is moved twice); unlinking must keep it.
 *
 *   Run:  node test/legacy-stair-link.test.mjs
 */
import assert from "node:assert/strict";

globalThis.game = { user: { isGM: true } };
globalThis.foundry = { utils: { randomID: () => "x" } };

const { replaceTeleportBehavior } = await import("../scripts/portal/portal-core.js");

function region(types) {
  const deleted = [], created = [];
  return {
    deleted, created,
    behaviors: { contents: types.map((type, i) => ({ id: "b" + i, type })) },
    deleteEmbeddedDocuments: async (_n, ids) => { deleted.push(...ids); },
    createEmbeddedDocuments: async (_n, docs) => { created.push(...docs); }
  };
}
const preset = { choice: false, revealed: true };

{
  const r = region(["changeLevel", "teleportToken"]);
  await replaceTeleportBehavior(r, ["Scene.a.Region.b"], preset);
  assert.deepEqual(r.deleted, ["b0", "b1"], "linking removes change level and the old teleport");
  assert.equal(r.created.length, 1);
}
{
  const r = region(["changeLevel", "teleportToken"]);
  await replaceTeleportBehavior(r, [], preset);
  assert.deepEqual(r.deleted, ["b1"], "unlinking keeps change level");
  assert.equal(r.created.length, 0);
}
console.log("ok");
