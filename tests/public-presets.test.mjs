import test from "node:test";
import assert from "node:assert/strict";
import { PRESETS, validateListing, validatePublicPresets } from "../material-profile-core.js";

const pmma = { id: "pmma", revision: 3, settings: { ...PRESETS[1].settings, burn: 0.07, decalage_ouvertures: 0.18 } };

test("Valeurs intégrées conservées pour les matériaux non calibrés", () => {
  assert.deepEqual(validatePublicPresets({ presets: [] }), PRESETS);
  const items = validatePublicPresets({ presets: [pmma] });
  assert.equal(items[0], PRESETS[0]);
  assert.equal(items[1].name, "PMMA 3 mm");
  assert.deepEqual(items[1].settings, pmma.settings);
  assert.equal(PRESETS[1].settings.burn, 0.1);
});

test("Lecture publique limitée aux réglages de départ valides", () => {
  for (const bad of [null, {}, { presets: [], profiles: [] }, { presets: [], canManagePresets: true },
    { presets: [pmma, pmma] }, { presets: [{ ...pmma, id: "secret" }] },
    { presets: [{ ...pmma, revision: 0 }] },
    { presets: [{ ...pmma, settings: { ...pmma.settings, decalage_ouvertures: 0.185 } }] }]) {
    assert.throws(() => validatePublicPresets(bad));
  }
});

test("Le partage public ne confère aucun droit d’écriture", () => {
  const data = { profiles: [], selected: null, presets: [pmma], publicPresets: true };
  const listing = validateListing(data);
  assert.equal(listing.publicPresets, true);
  assert.equal(listing.canManagePresets, false);
  assert.deepEqual(listing.presets, validatePublicPresets({ presets: [pmma] }));
  assert.equal(validateListing({ ...data, publicPresets: undefined, canManagePresets: true }).publicPresets, false);
});
