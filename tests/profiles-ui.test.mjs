import assert from "node:assert/strict";
import { test } from "node:test";
import { PRESETS } from "../material-profile-core.js";

// Minimal DOM and transport doubles. Real browser / Moodle testing remains necessary.
class Element {
  constructor(type = "text", value = "") {
    this.type = type; this.value = value; this.children = []; this.events = {};
    this.classList = { toggle() {} };
  }
  append(item) { this.children.push(item); }
  replaceChildren() { this.children = []; this.value = ""; }
  get options() { return this.children.flatMap(item => item.options?.length ? item.options : [item]); }
  addEventListener(event, callback) { this.events[event] = callback; }
  dispatchEvent(event) { return this.events[event.type]?.(event); }
  click() { return this.events.click?.(); }
  focus() {}
  get valueAsNumber() { return this.value === "" ? NaN : Number(this.value); }
}
function storage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
}
const sessionStorage = storage(), localStorage = storage();
const baseUrl = "https://techno-melh-xyz.github.io/photophore/";
const ids = ["profil-materiau", "nom-profil", "moodle-client-id", "config-moodle", "profil-statut",
  "profil-connexion", "profil-deconnexion", "profil-actualiser", "profil-creer", "profil-modifier", "profil-supprimer", "profil-nouveau"];

function mockDom(url) {
  const controls = Object.fromEntries(ids.map(id => [id, new Element()]));
  const fields = Object.fromEntries(Object.entries({ ...PRESETS[0].settings, x: 100, y: 100, h: 100 }).map(([k, v]) => [k, new Element("text", String(v))]));
  fields.outside = new Element("checkbox"); fields.outside.checked = true;
  fields.ph_empilable = new Element("checkbox"); fields.ph_empilable.checked = false;
  const form = new Element();
  form.elements = { namedItem: k => fields[k] };
  controls.formulaire = form;
  let applied = 0;
  form.addEventListener("profil-applique", () => { applied++; });
  const nav = { href: url, assign(value) { this.href = value.href; } };
  globalThis.document = { getElementById: id => controls[id], createElement: () => new Element() };
  globalThis.location = nav;
  globalThis.history = { replaceState() {} };
  globalThis.confirm = () => true;
  globalThis.sessionStorage = sessionStorage;
  globalThis.localStorage = localStorage;
  return { controls, fields, nav, applied: () => applied };
}
async function settle(condition) {
  for (let i=0; i<100 && !condition(); i++) await new Promise(resolve => setImmediate(resolve));
  assert.ok(condition(), "async action must settle");
}
test("flux UI avec serveur Moodle simulé : modèles, PKCE, CRUD, déconnexion", async () => {
  const realInterval = globalThis.setInterval;
  globalThis.setInterval = () => 0;
  const records = [];
  let nextId = 1, generation = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith("/oauth2/token")) {
      assert.equal(options.body.get("client_id"), "mock-public-id");
      assert.ok(options.body.get("code_verifier"));
      return Response.json({ access_token: "mock", token_type: "Bearer", expires_in: 3600 });
    }
    assert.ok(url.endsWith("/profiles/photophore"));
    assert.equal(options.headers.Authorization, "Bearer mock");
    let selected = null;
    if (options.method === "POST") {
      const data = JSON.parse(options.body);
      if (data.action === "create") {
        assert.equal(Object.keys(data.settings).length, 8);
        assert.equal(data.settings.FingerJoint_style, "springs");
        assert.ok(!("x" in data.settings));
        selected = nextId++;
        records.push({ id:selected, revision:1, name:data.name, settings:data.settings });
      } else {
        const i = records.findIndex(r => r.id === data.id);
        assert.ok(i >= 0);
        if (data.revision !== records[i].revision) return Response.json({error:"stale_profile"}, { status:409 });
        if (data.action === "delete") records.splice(i, 1);
        else {
          selected = data.id;
          records[i] = { id:data.id, revision:data.revision + 1, name:data.name, settings:data.settings };
        }
      }
    }
    return Response.json({ profiles: records, selected });
  };
  try {
    let ui = mockDom(baseUrl);
    await import("../material-profiles.js?test=" + (++generation));
    await settle(()=>!ui.controls["profil-connexion"].disabled);
    ui.fields.x.value = "145"; ui.fields.ph_empilable.checked = true;
    ui.controls["profil-materiau"].value = "preset:isorel";
    ui.controls["profil-materiau"].dispatchEvent(new Event("change"));
    assert.equal(ui.controls["nom-profil"].value, "Isorel 3 mm");
    assert.equal(ui.fields.x.value, "145");
    assert.equal(ui.applied(), 1);
    ui.fields.FingerJoint_style.value = "springs";
    ui.fields.burn.value = "0.25";
    ui.fields.decalage_ouvertures.value = "0.3";
    ui.controls["moodle-client-id"].value = "mock-public-id";
    await ui.controls["profil-connexion"].click();
    const authorize = new URL(ui.nav.href);
    assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
    assert.equal(authorize.searchParams.get("scope"), "local_appaccess:profiles");
    const callback = baseUrl + "?code=fake&state=" + authorize.searchParams.get("state");

    ui = mockDom(callback);
    await import("../material-profiles.js?test=" + (++generation));
    await settle(()=>!ui.controls["profil-creer"].disabled);
    assert.equal(ui.fields.x.value, "145");
    assert.equal(ui.fields.ph_empilable.checked, true);
    assert.equal(ui.fields.burn.value, "0.25");
    await ui.controls["profil-creer"].click();
    assert.equal(records.length, 1);
    assert.equal(ui.controls["profil-materiau"].value, "saved:1");
    assert.equal(records[0].settings.decalage_ouvertures, 0.3);
    ui.fields.burn.value = "0.15";
    await ui.controls["profil-modifier"].click();
    assert.equal(records[0].revision, 2);
    assert.equal(records[0].settings.burn, 0.15);

    // Reapplication restores the saved settings without touching project dimensions.
    ui.fields.burn.value = "0.9";
    ui.controls["profil-materiau"].dispatchEvent(new Event("change"));
    assert.equal(ui.fields.burn.value, "0.15");
    assert.equal(ui.fields.x.value, "145");
    // Remote modifications require reselection, never silent overwrite.
    records[0].revision++;
    await ui.controls["profil-modifier"].click();
    assert.match(ui.controls["profil-statut"].textContent, /changé sur un autre appareil/);
    await ui.controls["profil-actualiser"].click();
    assert.equal(ui.controls["profil-materiau"].value, "");
    assert.ok(ui.controls["profil-modifier"].disabled);
    ui.controls["profil-materiau"].value = "saved:1";
    ui.controls["profil-materiau"].dispatchEvent(new Event("change"));
    await ui.controls["profil-supprimer"].click();
    assert.equal(records.length, 0);
    ui.controls["profil-deconnexion"].click();
    assert.ok(ui.controls["profil-creer"].disabled);
    ui.controls["profil-materiau"].value = "preset:pmma";
    ui.controls["profil-materiau"].dispatchEvent(new Event("change"));
    assert.equal(ui.fields.burn.value, "0.1");
  } finally {
    globalThis.setInterval = realInterval;
    globalThis.fetch = realFetch;
  }
});
