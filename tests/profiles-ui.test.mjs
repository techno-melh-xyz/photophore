import assert from "node:assert/strict";
import { test } from "node:test";
import { PRESETS } from "../material-profile-core.js";
import {moodleConfig as config} from "../moodle-config.js";
const testClientId = config.clientId || "mock-public-id";
const tokenKey = "photophore:oauth:" + testClientId;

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
const ids = ["depart-admin", "depart-enregistrer", "depart-aide", "profil-materiau", "nom-profil", "moodle-client-id", "config-moodle", "profil-statut",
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
test("flux UI simulé : PKCE, contrôle des droits, reprise de session, profils et refus distincts", async () => {
  const realInterval = globalThis.setInterval;
  globalThis.setInterval = () => 0;
  const records = [];
  let nextId = 1, generation = 0, checkStatus = 200, profilesStatus = 200;
  const requests = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    requests.push(url);
    if (url.endsWith("/oauth2/token")) {
      assert.equal(options.body.get("client_id"), testClientId);
      assert.ok(options.body.get("code_verifier"));
      return Response.json({ access_token: "mock", token_type: "Bearer", expires_in: 3600 });
    }
    assert.equal(options.headers.Authorization, "Bearer mock");
    if (url.endsWith("/check/photophore")) {
      if (checkStatus === 401) return Response.json({ allowed:false, reason:"authorization_header_missing" }, {status:401});
      if (checkStatus === 403) return Response.json({ allowed:false }, {status:403});
      return Response.json({allowed:true, app:"photophore"});
    }
    assert.ok(url.endsWith("/profiles/photophore"));
    if (profilesStatus === 403) return Response.json({error:"forbidden"}, {status:403});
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
    ui.fields.decalage_ouvertures.value = "0.15";
    ui.controls["moodle-client-id"].value = testClientId;
    await ui.controls["profil-connexion"].click();
    const authorize = new URL(ui.nav.href);
    assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
    assert.equal(authorize.searchParams.get("scope"), "local_appaccess:check local_appaccess:profiles");
    assert.equal(authorize.searchParams.get("client_id"), testClientId);
    const callback = baseUrl + "?code=fake&state=" + authorize.searchParams.get("state");

    ui = mockDom(callback);
    await import("../material-profiles.js?test=" + (++generation));
    await settle(()=>!ui.controls["profil-creer"].disabled);
    assert.equal(ui.fields.x.value, "145");
    assert.equal(ui.fields.ph_empilable.checked, true);
    assert.equal(ui.fields.burn.value, "0.25");
    assert.deepEqual(requests, [config.token, config.check, config.profiles]);
    assert.equal(JSON.parse(sessionStorage.getItem(tokenKey)).token, "mock");
    assert.equal(JSON.parse(sessionStorage.getItem(tokenKey)).scope, config.scope);
    await ui.controls["profil-creer"].click();
    assert.equal(records.length, 1);
    assert.equal(ui.controls["profil-materiau"].value, "saved:1");
    assert.equal(records[0].settings.decalage_ouvertures, 0.15);
    assert.deepEqual(ui.controls["profil-materiau"].children.slice(1).map(group => group.label),
      ["Mes réglages", "Réglages de départ"]);
    ui.fields.decalage_ouvertures.value = "0.18";
    await ui.controls["profil-actualiser"].click();
    assert.equal(records[0].settings.decalage_ouvertures, 0.15);
    assert.equal(ui.fields.decalage_ouvertures.value, "0.18");
    ui.fields.burn.value = "0.15";
    await ui.controls["profil-modifier"].click();
    assert.equal(records[0].revision, 2);
    assert.equal(records[0].settings.decalage_ouvertures, 0.18);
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
    // Un refus de l'API de profils est distinct d'un refus d'accès à l'application.
    profilesStatus = 403;
    await ui.controls["profil-actualiser"].click();
    assert.match(ui.controls["profil-statut"].textContent, /Accès Moodle confirmé, mais API des profils refusée/);
    assert.equal(ui.controls["profil-deconnexion"].hidden, false);
    assert.ok(ui.controls["profil-creer"].disabled);
    assert.ok(ui.controls["profil-modifier"].disabled);
    assert.equal(JSON.parse(sessionStorage.getItem(tokenKey)).token, "mock");
    profilesStatus = 200;
    await ui.controls["profil-actualiser"].click();
    assert.equal(ui.controls["profil-creer"].disabled, false);
    // Recharger la page : même jeton dans le même onglet et vérification renouvelée.
    const beforeReload = requests.length;
    ui = mockDom(baseUrl);
    await import("../material-profiles.js?test=" + (++generation));
    await settle(()=>!ui.controls["profil-creer"].disabled);
    assert.deepEqual(requests.slice(beforeReload), [config.check, config.profiles]);
    ui.controls["profil-materiau"].value = "saved:1";
    ui.controls["profil-materiau"].dispatchEvent(new Event("change"));
    assert.equal(ui.fields.burn.value, "0.15");
    assert.equal(ui.fields.decalage_ouvertures.value, "0.18");
    await ui.controls["profil-supprimer"].click();
    assert.equal(records.length, 0);
    // Révocation des droits lors d'une actualisation : pas d'accès à l'API.
    checkStatus = 403;
    const beforeDenied = requests.length;
    await ui.controls["profil-actualiser"].click();
    assert.deepEqual(requests.slice(beforeDenied), [config.check]);
    assert.match(ui.controls["profil-statut"].textContent, /Vérification des droits : HTTP 403/);
    assert.equal(ui.controls["profil-connexion"].hidden, false);
    assert.ok(ui.controls["profil-creer"].disabled);
    assert.equal(sessionStorage.getItem(tokenKey), null);
    // Diagnostic historique du plugin si Apache ne transmet pas Authorization.
    sessionStorage.setItem(tokenKey, JSON.stringify({token:"mock", expires:Date.now()+60000, scope:config.scope}));
    checkStatus = 401;
    ui = mockDom(baseUrl);
    await import("../material-profiles.js?test=" + (++generation));
    await settle(()=>!ui.controls["profil-connexion"].disabled);
    assert.match(ui.controls["profil-statut"].textContent, /HTTP 401.*CGIPassAuth On/);
    assert.equal(sessionStorage.getItem(tokenKey), null);
    // Cycle de connexion puis déconnexion explicite : aucun jeton de session restant.
    sessionStorage.setItem(tokenKey, JSON.stringify({token:"mock", expires:Date.now()+60000, scope:config.scope}));
    checkStatus = 200;
    ui = mockDom(baseUrl);
    await import("../material-profiles.js?test=" + (++generation));
    await settle(()=>!ui.controls["profil-creer"].disabled);
    ui.controls["profil-deconnexion"].click();
    assert.equal(sessionStorage.getItem(tokenKey), null);
    assert.ok(ui.controls["profil-creer"].disabled);
    ui.controls["profil-materiau"].value = "preset:pmma";
    ui.controls["profil-materiau"].dispatchEvent(new Event("change"));
    assert.equal(ui.fields.burn.value, "0.1");
  } finally {
    globalThis.setInterval = realInterval;
    globalThis.fetch = realFetch;
  }
});

test("réglages communs : administrateur, annulation, conflit, révocation et lecture", async () => {
  const { fetch, setInterval, confirm } = globalThis;
  globalThis.setInterval = () => 0;
  let admin = true, stored = null, writes = 0;
  sessionStorage.setItem(tokenKey, JSON.stringify({ token:"mock", expires:Date.now()+60000, scope:config.scope }));
  globalThis.fetch = async (url, options) => {
    if (url === config.check) return Response.json({allowed:true, app:"photophore"});
    assert.equal(url, config.profiles);
    if (!options.body) return Response.json({profiles:[], selected:null, canManagePresets:admin, presets:stored ? [stored] : []});
    writes++;
    if (!admin) return Response.json({error:"admin_required"}, {status:403});
    const body = JSON.parse(options.body);
    assert.deepEqual(Object.keys(body).sort(), ["action", "preset", "revision", "settings"]);
    assert.equal(body.action, "save_preset");
    assert.equal(body.preset, "isorel");
    assert.ok(!("x" in body.settings));
    if (body.revision !== (stored?.revision ?? 0)) return Response.json({error:"stale_preset"}, {status:409});
    stored = { id:body.preset, revision:body.revision+1, settings:body.settings };
    return Response.json({preset:stored});
  };
  try {
    let ui = mockDom(baseUrl);
    const choose = id => {
      ui.controls["profil-materiau"].value = "preset:" + id;
      ui.controls["profil-materiau"].dispatchEvent(new Event("change"));
    };
    await import("../material-profiles.js?admin=1");
    await settle(()=>!ui.controls["profil-creer"].disabled);
    assert.equal(ui.controls["depart-admin"].hidden, false);
    const button = ui.controls["depart-enregistrer"];
    assert.equal(button.disabled, true);
    choose("isorel");
    assert.equal(button.disabled, false);
    ui.fields.decalage_ouvertures.value = "0.18";
    globalThis.confirm = () => false;
    await button.click();
    assert.equal(writes, 0);
    globalThis.confirm = text => text.includes("Isorel 3 mm");
    await button.click();
    assert.equal(stored.settings.decalage_ouvertures, 0.18);
    choose("pmma");
    assert.equal(ui.fields.decalage_ouvertures.value, "0.1");
    choose("isorel");
    assert.equal(ui.fields.decalage_ouvertures.value, "0.18");
    stored.revision++;
    ui.fields.decalage_ouvertures.value = "0.15";
    await button.click();
    assert.match(ui.controls["profil-statut"].textContent, /ont changé/);
    await ui.controls["profil-actualiser"].click();
    assert.equal(ui.fields.decalage_ouvertures.value, "0.15");
    assert.equal(button.disabled, true);
    choose("isorel");
    admin = false;
    await button.click();
    assert.equal(ui.controls["depart-admin"].hidden, true);
    assert.equal(writes, 3);
    ui = mockDom(baseUrl);
    await import("../material-profiles.js?admin=2");
    await settle(()=>!ui.controls["profil-creer"].disabled);
    choose("isorel");
    assert.equal(ui.fields.decalage_ouvertures.value, "0.18");
    assert.equal(ui.controls["depart-admin"].hidden, true);
    await ui.controls["depart-enregistrer"].click();
    assert.equal(writes, 3);
    ui.controls["profil-deconnexion"].click();
    choose("isorel");
    assert.equal(ui.fields.decalage_ouvertures.value, "0.1");
  } finally {
    Object.assign(globalThis, {fetch, setInterval, confirm});
    sessionStorage.removeItem(tokenKey);
  }
});
