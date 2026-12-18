import assert from "node:assert/strict";
import { test } from "node:test";
import { FIELDS, PRESETS, readSettings, applySettings, validateSettings, validateName, validateListing } from "../material-profile-core.js";

const initial = PRESETS[0].settings;
function mockForm() {
  const values = Object.fromEntries([...FIELDS, "x", "y", "h", "outside", "ph_empilable"].map(key => {
    const value = initial[key] ?? "200";
    return [key, { value: String(value), get valueAsNumber() { return this.value === "" ? NaN : Number(this.value); } }];
  }));
  return { elements: { namedItem: field => values[field] }, values };
}
test("les modèles sont à 3 mm et reprennent les réglages historiques", () => {
  assert.deepEqual(PRESETS.map(p => p.name), ["Isorel 3 mm", "PMMA 3 mm"]);
  assert.deepEqual(PRESETS[0].settings, PRESETS[1].settings);
  assert.equal(PRESETS[0].settings.thickness, 3);
  assert.equal(PRESETS[0].settings.decalage_ouvertures, 0.1);
});
test("un profil n'affecte jamais les dimensions ou l'empilage", () => {
  const form = mockForm();
  const updated = { ...initial, thickness: 4, burn: 0.2, decalage_ouvertures: 0.3, FingerJoint_style: "springs" };
  applySettings(form, updated);
  assert.deepEqual(readSettings(form), updated);
  for (const field of ["x", "y", "h", "outside", "ph_empilable"]) assert.equal(form.values[field].value, "200");
});
test("les ouvertures conservent les centièmes de millimètre", () => {
  const form = mockForm();
  for (const value of [0, 0.01, 0.1, 0.15, 0.16, 0.18, 0.29, 20]) {
    applySettings(form, { ...initial, decalage_ouvertures: value });
    assert.equal(readSettings(form).decalage_ouvertures, value);
  }
});
test("les valeurs invalides ou champs inconnus sont refusés", () => {
  for (const bad of [{ thickness: NaN }, { burn: -1 }, { decalage_ouvertures: 0.155 }, { FingerJoint_style: "barbs" }, { thickness: "3" }, { x: 100 }]) {
    assert.throws(() => validateSettings({ ...initial, ...bad }));
  }
  assert.throws(() => validateName("<script>"));
  assert.equal(validateName(" PMMA 3 mm "), "PMMA 3 mm");
});
test("validation de la liste de profils du serveur", () => {
  const profile = { id: 1, revision: 1, name: "Isorel 3 mm", settings: initial };
  assert.deepEqual(validateListing({ profiles: [profile], selected: 1 }), { profiles: [profile], selected: 1 });
  assert.throws(() => validateListing({ profiles: [profile, profile], selected: 1 }));
  assert.throws(() => validateListing({ profiles: [profile], selected: 99 }));
  assert.throws(() => validateListing({ profiles: [{ ...profile, revision: 0 }], selected: 1 }));
});

test("seuls les deux matériaux connus et une autorisation explicite sont acceptés", () => {
  const base = {profiles: [], selected: null};
  const item = {id:"pmma", revision:1, settings:initial};
  const listing = validateListing({...base, presets:[item], canManagePresets:"true"});
  assert.equal(listing.canManagePresets, false);
  assert.equal(listing.presets[1].name, "PMMA 3 mm");
  assert.throws(() => validateListing({...base, presets:[item, item]}));
  for (const invalid of [{id:"bois"}, {revision:0}, {settings:{...initial,x:5}}]) {
    assert.throws(() => validateListing({...base, presets:[{...item,...invalid}]}));
  }
});
