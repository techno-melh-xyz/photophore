import test from "node:test";
import assert from "node:assert/strict";
import { PRESETS, validateListing, validatePublicPresets, validateSettings } from "../material-profile-core.js";

const pmma = { id: "pmma", revision: 3, settings: { ...PRESETS[1].settings, burn: 0.07, decalage_ouvertures: 0.18 } };

test("Valeurs intégrées conservées pour les matériaux non calibrés", () => {
  assert.deepEqual(validatePublicPresets({ presets: [] }), PRESETS);
  const items = validatePublicPresets({ presets: [pmma] });
  assert.equal(items[0], PRESETS[0]);
  assert.equal(items[1].name, "PMMA 3 mm");
  assert.deepEqual(items[1].settings, pmma.settings);
  assert.deepEqual(PRESETS.map(p => p.settings.burn), [0.085, 0.075]);
});

test("Correction des deux valeurs historiques, en conservant les autres réglages", () => {
  const presets = PRESETS.map((p, i) => ({ id: p.id, revision: 2,
    settings: { ...p.settings, burn: [0.85, 0.75][i], decalage_ouvertures: [0.16, 0.17][i] } }));
  for (const list of [validatePublicPresets({ presets }), validateListing({ profiles: [], selected: null, presets }).presets]) {
    assert.deepEqual(list.map(p => p.settings.burn), [0.085, 0.075]);
    assert.deepEqual(list.map(p => p.settings.decalage_ouvertures), [0.16, 0.17]);
  }
});

test("Une ancienne compensation personnelle ne bloque pas la liste", () => {
  const profiles = [0.85, 0.18].map((burn, i) => ({ id: i + 1, revision: 2, name: "Profil " + i,
    settings: { ...pmma.settings, burn } }));
  const result = validateListing({ profiles, selected: null });
  assert.equal(result.profiles[0].invalidBurn, 0.85);
  assert.equal(result.profiles[1].settings.burn, 0.18);
});

test("Le plafond de 0,2 mm est inclusif et indépendant du surplus", () => {
  for (const burn of [0, 0.075, 0.085, 0.2]) {
    assert.equal(validateSettings({ ...pmma.settings, burn, decalage_ouvertures: 0.2 }).burn, burn);
  }
  for (const burn of [-0.001, 0.20001, 0.201, 0.75, 0.85, Infinity, NaN]) {
    assert.throws(() => validateSettings({ ...pmma.settings, burn }), /compensation laser/);
  }
});

test("Surplus de 0 à 0,20 mm inclus par centième", () => {
  for (let i = 0; i <= 20; i++) {
    const settings = { ...pmma.settings, decalage_ouvertures: i / 100 };
    assert.deepEqual(validateSettings(settings), settings);
  }
  for (const value of [-0.01, 0.155, 0.201, 0.21, 1, NaN, Infinity]) {
    assert.throws(() => validateSettings({ ...pmma.settings, decalage_ouvertures: value }), /Surplus/);
  }
});

test("Anciens profils hors limite lisibles sans modifier les données enregistrées", () => {
  const settings = { ...pmma.settings, decalage_ouvertures: 0.25 };
  const presets = [{ ...pmma, settings }];
  const profiles = [{ id: 1, revision: 1, name: "Essai", settings: { ...settings, burn: 0.4 } }];
  const data = validateListing({ profiles, selected: 1, presets });
  assert.equal(data.profiles[0].invalidSurplus, 0.25);
  assert.equal(data.profiles[0].invalidBurn, 0.4);
  assert.equal(data.presets[1].settings.decalage_ouvertures, 0.2);
  assert.deepEqual(validatePublicPresets({ presets }), data.presets);
  assert.equal(settings.decalage_ouvertures, 0.25);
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
