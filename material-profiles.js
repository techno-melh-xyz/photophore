import { moodleConfig as config } from "./moodle-config.js";
import { FIELDS, PRESETS, readSettings, applySettings, validateName, validateListing } from "./material-profile-core.js";

const $ = id => document.getElementById(id);
const form = $("formulaire");
const select = $("profil-materiau");
const name = $("nom-profil");
const clientInput = $("moodle-client-id");
const currentKey = "photophore:moodle-client-id";
const pendingKey = "photophore:oauth-pkce";
const draftFields = [...FIELDS, "x", "y", "h", "outside", "ph_empilable"];
let clientId = config.clientId.trim();
if (!clientId) {
  try { clientId = localStorage.getItem(currentKey) || ""; } catch {}
}
clientInput.value = clientId;
if (config.clientId) $("config-moodle").hidden = true;
else if (!clientId) $("config-moodle").open = false;

let token = null, expires = 0, profiles = [], busy = false;
let selectedRecord = null;

function note(message, error = false) {
  $("profil-statut").textContent = message;
  $("profil-statut").classList.toggle("erreur", error);
}
function connected() { return !!token && Date.now() < expires; }
function updateControls() {
  const online = connected();
  $("profil-connexion").hidden = online;
  $("profil-deconnexion").hidden = !online;
  $("profil-connexion").disabled = busy;
  $("profil-deconnexion").disabled = busy;
  $("profil-actualiser").hidden = !online;
  $("profil-actualiser").disabled = busy;
  $("profil-creer").disabled = !online || busy;
  $("profil-modifier").disabled = !online || busy || !selectedRecord;
  $("profil-supprimer").disabled = !online || busy || !selectedRecord;
  select.disabled = busy;
  name.disabled = busy;
  clientInput.disabled = busy || online;
  $("profil-nouveau").disabled = busy;
}
function option(parent, value, label) {
  const item = document.createElement("option");
  item.value = value;
  item.textContent = label;
  parent.append(item);
}
function renderList(value = select.value) {
  select.replaceChildren();
  option(select, "", "Réglages manuels");
  if (profiles.length) {
    const saved = document.createElement("optgroup");
    saved.label = "Mes profils Moodle";
    for (const profile of profiles) option(saved, "saved:" + profile.id, profile.name);
    select.append(saved);
  }
  const defaults = document.createElement("optgroup");
  defaults.label = "Modèles de départ (à calibrer)";
  for (const preset of PRESETS) option(defaults, "preset:" + preset.id, preset.name);
  select.append(defaults);
  select.value = [...select.options].some(o => o.value === value) ? value : "";
  selectedRecord = profiles.find(p => select.value === "saved:" + p.id) || null;
  updateControls();
}
function choose() {
  selectedRecord = profiles.find(p => select.value === "saved:" + p.id) || null;
  const preset = PRESETS.find(p => select.value === "preset:" + p.id);
  const profile = selectedRecord || preset;
  if (profile) {
    applySettings(form, profile.settings);
    name.value = profile.name;
    form.dispatchEvent(new Event("profil-applique"));
    note(preset ? "Modèle appliqué. Calibrez les réglages, puis enregistrez votre profil dans Moodle." :
      "Profil appliqué. Cliquez sur Générer pour actualiser le SVG.");
  } else {
    name.value = "";
    note("Réglages manuels. Les valeurs actuelles sont conservées.");
  }
  updateControls();
}
function clearConnection() {
  token = null;
  expires = 0;
  profiles = [];
  if (select.value.startsWith("saved:")) {
    select.value = "";
    name.value = "";
  }
  renderList();
}
function b64(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function random() { return b64(crypto.getRandomValues(new Uint8Array(32))); }
function snapshot() {
  return Object.fromEntries(draftFields.map(field => {
    const control = form.elements.namedItem(field);
    return [field, control.type === "checkbox" ? control.checked : control.value];
  }));
}
function restore(draft) {
  if (!draft || typeof draft !== "object") return;
  for (const field of draftFields) {
    const control = form.elements.namedItem(field);
    const value = draft[field];
    if (control.type === "checkbox" && typeof value === "boolean") control.checked = value;
    else if (typeof value === "string" && control.type !== "checkbox") control.value = value;
  }
  form.dispatchEvent(new Event("profil-applique"));
}
async function request(url, options = {}) {
  try {
    return await fetch(url, { ...options, credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000) });
  } catch {
    throw Error("Communication impossible avec Moodle. Vérifiez le réseau, les URL du routeur et CORS.");
  }
}
async function login() {
  clientId = (config.clientId || clientInput.value).trim();
  if (!/^[A-Za-z0-9._~:-]{1,255}$/.test(clientId)) {
    $("config-moodle").open = true;
    throw Error("Renseignez le Client ID public de Photophore (Moodle), puis reconnectez-vous.");
  }
  if (!config.clientId) {
    try { localStorage.setItem(currentKey, clientId); } catch {}
  }
  const verifier = random(), state = random();
  const challenge = b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  sessionStorage.setItem(pendingKey, JSON.stringify({
    verifier, state, created: Date.now(), clientId, draft: snapshot(), profileName: name.value,
    selection: select.value.startsWith("preset:") ? select.value : ""
  }));
  const url = new URL(config.authorize);
  url.search = new URLSearchParams({
    response_type: "code", client_id: clientId, redirect_uri: config.redirectUri, scope: config.scope,
    state, code_challenge: challenge, code_challenge_method: "S256"
  });
  location.assign(url);
}
async function callback() {
  const url = new URL(location.href);
  if (!url.searchParams.has("code") && !url.searchParams.has("error")) return;
  const code = url.searchParams.get("code"), state = url.searchParams.get("state");
  const raw = sessionStorage.getItem(pendingKey);
  sessionStorage.removeItem(pendingKey);
  for (const key of ["code", "state", "error", "error_description", "error_uri"]) url.searchParams.delete(key);
  history.replaceState(null, "", url.pathname + url.search + url.hash);
  const pending = raw ? JSON.parse(raw) : null;
  if (!pending || state !== pending.state || !Number.isFinite(pending.created) ||
      Date.now() < pending.created || Date.now() - pending.created > 600000 ||
      !/^[A-Za-z0-9._~:-]{1,255}$/.test(pending.clientId) ||
      (config.clientId && pending.clientId !== config.clientId)) {
    throw Error("Retour OAuth invalide ou expiré. Reconnectez-vous.");
  }
  restore(pending.draft);
  name.value = typeof pending.profileName === "string" ? pending.profileName : "";
  renderList(pending.selection);
  if (!code) throw Error("Connexion Moodle annulée.");
  clientId = pending.clientId;
  clientInput.value = clientId;
  const response = await request(config.token, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code", client_id: clientId, redirect_uri: config.redirectUri,
      code, code_verifier: pending.verifier
    })
  });
  if (!response.ok) throw Error("Échange OAuth impossible (HTTP " + response.status + ").");
  const data = await response.json();
  if (typeof data.access_token !== "string" || !data.access_token ||
      String(data.token_type).toLowerCase() !== "bearer" ||
      !Number.isFinite(Number(data.expires_in)) || Number(data.expires_in) <= 0) {
    throw Error("Réponse OAuth invalide.");
  }
  token = data.access_token;
  expires = Date.now() + Number(data.expires_in) * 1000;
  // Le jeton reste en mémoire : aucun secret ni jeton persistant dans le navigateur.
  try { await refresh(); } catch (error) { clearConnection(); throw error; }
}
async function exchange(payload) {
  if (!connected()) {
    clearConnection();
    throw Error("Connectez-vous à Moodle pour enregistrer vos profils.");
  }
  const headers = { Accept: "application/json", Authorization: "Bearer " + token };
  const options = { headers };
  if (payload) {
    headers["Content-Type"] = "application/json";
    options.method = "POST";
    options.body = JSON.stringify(payload);
  }
  const response = await request(config.profiles, options);
  if (response.status === 401 || response.status === 403) {
    clearConnection();
    throw Error("Session expirée ou accès refusé. Vérifiez le client et le scope local_appaccess:profiles.");
  }
  if (!response.ok) {
    let code;
    try { code = (await response.json()).error; } catch {}
    const errors = {
      duplicate_name: "Un profil porte déjà ce nom. Sélectionnez-le pour le modifier ou choisissez un autre nom.",
      stale_profile: "Ce profil a changé sur un autre appareil. Actualisez la liste et sélectionnez-le à nouveau.",
      not_found: "Ce profil n'existe plus. Actualisez la liste.",
      profile_limit: "La limite de 100 profils est atteinte.",
      invalid_profile: "Profil refusé. Vérifiez son nom et les réglages.",
      busy: "Moodle est occupé. Réessayez."
    };
    throw Error(errors[code] || (response.status === 404 ?
      "Route des profils introuvable. Installez local_appaccess 0.3.0-alpha et purgez les caches Moodle." :
      "Moodle : erreur HTTP " + response.status + "."));
  }
  if (!connected()) throw Error("Session expirée. Reconnectez-vous.");
  return validateListing(await response.json());
}
async function refresh() {
  const previous = selectedRecord;
  const result = await exchange();
  profiles = result.profiles;
  const current = previous && profiles.find(p => p.id === previous.id);
  // Ne pas rattacher les réglages en cours à une version distante modifiée.
  if (previous && (!current || current.revision !== previous.revision)) {
    renderList("");
    note("Le profil sélectionné a changé ou a été supprimé. Resélectionnez-le avant de le modifier.");
  } else {
    renderList();
    note("Connecté à Moodle · " + profiles.length + " profil(s) personnel(s).");
  }
}
async function save(action) {
  const payload = { action, name: validateName(name.value), settings: readSettings(form) };
  if (action === "update") {
    if (!selectedRecord) throw Error("Sélectionnez un profil Moodle.");
    payload.id = selectedRecord.id;
    payload.revision = selectedRecord.revision;
  }
  const result = await exchange(payload);
  profiles = result.profiles;
  renderList("saved:" + result.selected);
  name.value = selectedRecord.name;
  note("Profil « " + selectedRecord.name + " » enregistré dans Moodle.");
}
async function remove() {
  if (!selectedRecord || !confirm("Supprimer le profil « " + selectedRecord.name + " » de Moodle ?")) return;
  const result = await exchange({ action: "delete", id: selectedRecord.id, revision: selectedRecord.revision });
  profiles = result.profiles;
  renderList("");
  name.value = "";
  note("Profil supprimé. Les réglages actuels sont conservés.");
}
async function run(action) {
  if (busy) return;
  busy = true;
  updateControls();
  try { await action(); } catch (error) { note(error.message || "Opération impossible.", true); }
  finally { busy = false; updateControls(); }
}
select.addEventListener("change", choose);
$("profil-connexion").addEventListener("click", () => run(login));
$("profil-deconnexion").addEventListener("click", () => {
  clearConnection();
  note("Déconnecté des profils Moodle. Les réglages actuels restent utilisables.");
});
$("profil-actualiser").addEventListener("click", () => run(refresh));
$("profil-creer").addEventListener("click", () => run(() => save("create")));
$("profil-modifier").addEventListener("click", () => run(() => save("update")));
$("profil-supprimer").addEventListener("click", () => run(remove));
$("profil-nouveau").addEventListener("click", () => {
  renderList(""); name.value = "";
  name.focus();
  note("Donnez un nom aux réglages actuels et cliquez sur Créer.");
});
form.addEventListener("reset", () => {
  renderList(""); name.value = "";
  note("Valeurs par défaut. Les profils Moodle ne sont pas modifiés.");
  // Un reset natif restaure aussi la valeur du champ de configuration inclus dans le formulaire.
  setTimeout(() => { name.value = ""; clientInput.value = clientId; renderList(""); }, 0);
});
renderList();
run(callback);
setInterval(() => {
  if (!busy && token && !connected()) {
    clearConnection();
    note("Session Moodle expirée. Reconnectez-vous pour retrouver vos profils.");
  }
}, 1000);
