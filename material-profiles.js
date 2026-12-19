import { moodleConfig as config } from "./moodle-config.js?v=20261219-1";
import { FIELDS, PRESETS, readSettings, applySettings, validateName, validateListing, validatePreset,
  validatePublicPresets } from "./material-profile-core.js?v=20261219-3";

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
let verified = false, profilesReady = false;
let selectedRecord = null;
let presets = PRESETS, canManagePresets = false, publicEnabled = false;
function selectedPreset() { return presets.find(p => select.value === "preset:" + p.id); }
function audience() { return publicEnabled ? "tout le monde, même sans connexion" : "les utilisateurs connectés"; }

function note(message, error = false) {
  $("profil-statut").textContent = message;
  $("profil-statut").classList.toggle("erreur", error);
}
function validToken() { return !!token && Date.now() < expires; }
function connected() { return verified && validToken(); }
function sessionKey() { return "photophore:oauth:" + clientId; }
function clearSession() {
  try { sessionStorage.removeItem(sessionKey()); } catch {}
}
function rememberSession() {
  try { sessionStorage.setItem(sessionKey(), JSON.stringify({ token, expires, scope: config.scope })); } catch {}
}
function updateControls() {
  const online = connected();
  const canSave = online && profilesReady && !busy && form.elements.namedItem("burn").validity.valid &&
    form.elements.namedItem("decalage_ouvertures").validity.valid;
  $("profil-connexion").hidden = online;
  $("profil-deconnexion").hidden = !online;
  $("profil-connexion").disabled = busy;
  $("profil-deconnexion").disabled = busy;
  $("profil-actualiser").disabled = busy;
  $("profil-creer").disabled = !canSave;
  $("profil-modifier").disabled = !canSave || !selectedRecord;
  $("profil-supprimer").disabled = !online || !profilesReady || busy || !selectedRecord;
  const preset = selectedPreset();
  const admin = online && canManagePresets;
  $("depart-admin").hidden = !admin;
  $("depart-enregistrer").disabled = !admin || !canSave || !preset;
  $("depart-aide").textContent = preset
    ? "Ce bouton modifie « " + preset.name + " » pour " + audience() + "."
    : "Sélectionnez un matériau dans « Réglages de départ » pour le modifier.";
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
    saved.label = "Mes réglages";
    for (const profile of profiles) option(saved, "saved:" + profile.id, profile.name);
    select.append(saved);
  }
  const defaults = document.createElement("optgroup");
  defaults.label = "Réglages de départ";
  for (const preset of presets) option(defaults, "preset:" + preset.id, preset.name);
  select.append(defaults);
  select.value = [...select.options].some(o => o.value === value) ? value : "";
  selectedRecord = profiles.find(p => select.value === "saved:" + p.id) || null;
  updateControls();
}
function choose() {
  selectedRecord = profiles.find(p => select.value === "saved:" + p.id) || null;
  const preset = selectedPreset();
  const profile = selectedRecord || preset;
  if (profile) {
    applySettings(form, profile.settings);
    if (profile.invalidBurn) form.elements.namedItem("burn").value = "";
    if (profile.invalidSurplus) {
      const field = form.elements.namedItem("decalage_ouvertures");
      field.value = "";
      field.closest("details").open = true;
    }
    name.value = profile.name;
    form.dispatchEvent(new Event("profil-applique"));
    if (profile.invalidSurplus) {
      const fields = profile.invalidBurn ? "le surplus et la compensation laser" : "le surplus";
      note("Ancien surplus de " + profile.invalidSurplus.toLocaleString("fr-FR") +
        " mm hors limite. Corrigez " + fields + " puis cliquez sur « Mettre à jour ».", true);
    } else if (profile.invalidBurn) {
      note("Ancienne compensation de " + profile.invalidBurn.toLocaleString("fr-FR") +
        " mm hors limite. Saisissez une valeur entre 0 et 0,2 mm puis cliquez sur « Mettre à jour ».", true);
    } else if (preset) {
      note((preset.revision ? "Réglages communs appliqués" : "Valeurs intégrées appliquées") + " pour « " + preset.name + " ».");
    } else {
      note("Profil appliqué. Cliquez sur Générer pour actualiser le SVG.");
    }
  } else {
    name.value = "";
    note("Réglages manuels. Les valeurs actuelles sont conservées.");
  }
  updateControls();
}
function clearProfiles() {
  profilesReady = false;
  profiles = [];
  canManagePresets = false;
  publicEnabled = false;
  const wasShared = selectedPreset()?.revision;
  presets = PRESETS;
  if (wasShared || select.value.startsWith("saved:")) {
    select.value = "";
    name.value = "";
  }
  renderList();
}
function clearConnection() {
  clearSession();
  token = null;
  expires = 0;
  verified = false;
  clearProfiles();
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
async function request(url, options = {}, stage = "Moodle") {
  try {
    return await fetch(url, { ...options, credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000) });
  } catch {
    throw Error(stage + " : communication impossible avec Moodle. Vérifiez le réseau, les URL du routeur et CORS.");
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
  clearSession();
  const verifier = random(), state = random();
  const challenge = b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  sessionStorage.setItem(pendingKey, JSON.stringify({
    verifier, state, scope: config.scope, created: Date.now(), clientId, draft: snapshot(), profileName: name.value,
    selection: select.value.startsWith("preset:") ? select.value : ""
  }));
  const url = new URL(config.authorize);
  url.search = new URLSearchParams({
    response_type: "code", client_id: clientId, redirect_uri: config.redirectUri, scope: config.scope,
    state, code_challenge: challenge, code_challenge_method: "S256"
  });
  location.assign(url);
}
async function verifyAccess() {
  if (!validToken()) {
    clearConnection();
    throw Error("Session Moodle expirée. Reconnectez-vous.");
  }
  note("Vérification des droits Moodle…");
  try {
    const response = await request(config.check, {
      headers: { Accept: "application/json", Authorization: "Bearer " + token }
    }, "Vérification des droits");
    if (response.status === 401) {
      let reason;
      try { reason = (await response.json()).reason; } catch {}
      const diagnoses = {
        authorization_header_missing: "En-tête Authorization absent (vérifiez CGIPassAuth On sur Apache).",
        oauth_user_missing: "Moodle n’a pas reconnu l’utilisateur OAuth.",
        oauth_client_missing: "Moodle n’a pas reconnu le client OAuth.",
        oauth_user_mismatch: "Le compte Moodle ne correspond pas à l’utilisateur du jeton."
      };
      throw Error("Vérification des droits : HTTP 401. " + (diagnoses[reason] || "Session non reconnue ou expirée.") + " Reconnectez-vous.");
    }
    if (response.status === 403) {
      throw Error("Vérification des droits : HTTP 403. Vérifiez que le scope local_appaccess:check est autorisé, que l’application photophore est active dans le gestionnaire, que son Client ID correspond et que votre compte ou rôle est autorisé.");
    }
    if (!response.ok) throw Error("Vérification des droits Moodle impossible (HTTP " + response.status + ").");
    const result = await response.json();
    if (!validToken() || result.allowed !== true || result.app !== config.app) {
      throw Error("Moodle n’a pas confirmé votre droit d’accès à Photophore.");
    }
    verified = true;
    rememberSession();
    updateControls();
  } catch (error) {
    clearConnection();
    throw error;
  }
}
// Réservé au mode visiteur. Aucune donnée OAuth et aucun cookie ne sont transmis.
async function refreshPublic() {
  const previous = selectedPreset();
  let status;
  try {
    const response = await fetch(config.publicPresets, {
      headers: { Accept: "application/json" }, credentials: "omit", cache: "no-store",
      redirect: "error", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) throw Error();
    presets = validatePublicPresets(await response.json());
    status = presets.some(p => p.revision)
      ? "Réglages de départ chargés. Sélectionnez un matériau pour les appliquer."
      : "Aucun réglage commun enregistré. Les valeurs intégrées sont disponibles.";
  } catch {
    presets = PRESETS;
    status = "Réglages communs indisponibles. Les valeurs intégrées restent disponibles.";
  }
  // Ne jamais écraser les ajustements manuels lors d’une actualisation.
  if (previous && previous.revision !== selectedPreset()?.revision) {
    renderList("");
    status += " Vos valeurs sont conservées. Sélectionnez à nouveau le matériau.";
  } else {
    renderList();
  }
  note(status);
}
async function resume() {
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(sessionKey()) || "null"); } catch {}
  if (!saved || typeof saved.token !== "string" || !saved.token ||
      !Number.isFinite(saved.expires) || saved.expires <= Date.now() || saved.scope !== config.scope) {
    clearSession();
    return refreshPublic();
  }
  token = saved.token;
  expires = saved.expires;
  await refresh();
}
async function callback() {
  const url = new URL(location.href);
  if (!url.searchParams.has("code") && !url.searchParams.has("error")) return resume();
  clearSession();
  const code = url.searchParams.get("code"), state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  const raw = sessionStorage.getItem(pendingKey);
  sessionStorage.removeItem(pendingKey);
  for (const key of ["code", "state", "error", "error_description", "error_uri"]) url.searchParams.delete(key);
  history.replaceState(null, "", url.pathname + url.search + url.hash);
  const pending = raw ? JSON.parse(raw) : null;
  if (!pending || state !== pending.state || !Number.isFinite(pending.created) ||
      Date.now() < pending.created || Date.now() - pending.created > 600000 ||
      !/^[A-Za-z0-9._~:-]{1,255}$/.test(pending.clientId) ||
      (config.clientId && pending.clientId !== config.clientId) || pending.scope !== config.scope) {
    throw Error("Retour OAuth invalide ou expiré. Reconnectez-vous.");
  }
  restore(pending.draft);
  name.value = typeof pending.profileName === "string" ? pending.profileName : "";
  renderList(pending.selection);
  if (!code) {
    if (oauthError === "invalid_scope") {
      throw Error("Moodle a refusé les permissions OAuth. Autorisez local_appaccess:check et local_appaccess:profiles dans le client Photophore, puis reconnectez-vous.");
    }
    throw Error("Connexion Moodle annulée ou refusée.");
  }
  clientId = pending.clientId;
  clientInput.value = clientId;
  note("Vérification de votre connexion Moodle…");
  const response = await request(config.token, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code", client_id: clientId, redirect_uri: config.redirectUri,
      code, code_verifier: pending.verifier
    })
  }, "Échange OAuth");
  if (!response.ok) throw Error("Échange OAuth impossible (HTTP " + response.status + ").");
  const data = await response.json();
  if (typeof data.access_token !== "string" || !data.access_token ||
      String(data.token_type).toLowerCase() !== "bearer" ||
      !Number.isFinite(Number(data.expires_in)) || Number(data.expires_in) <= 0) {
    throw Error("Réponse OAuth invalide.");
  }
  token = data.access_token;
  expires = Date.now() + Number(data.expires_in) * 1000;
  // Comme Gestion de classe, vérifier d’abord les droits et conserver le jeton
  // temporaire dans sessionStorage uniquement après vérification réussie.
  await refresh();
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
  const response = await request(config.profiles, options, "API des profils");
  if (response.status === 401) {
    clearConnection();
    throw Error("API des profils : HTTP 401. Session OAuth non reconnue ou expirée. Reconnectez-vous.");
  }
  if (response.status === 403 && payload?.action === "save_preset") {
    canManagePresets = false;
    throw Error("Enregistrement refusé. Actualisez la liste et vérifiez vos droits d’administration Moodle.");
  }
  if (response.status === 403) {
    clearProfiles();
    // Une révocation des droits peut aussi expliquer le 403. Recontrôler le
    // compte via la même route que Gestion de classe avant le diagnostic du scope.
    await verifyAccess();
    throw Error("Accès Moodle confirmé, mais API des profils refusée (HTTP 403). Vérifiez local_appaccess:profiles dans le client OAuth 2 Photophore, purgez les caches si nécessaire, puis déconnectez-vous et reconnectez-vous.");
  }
  if (!response.ok) {
    let code;
    try { code = (await response.json()).error; } catch {}
    const errors = {
      stale_preset: "Ces réglages de départ ont changé. Cliquez sur Actualiser, puis sélectionnez à nouveau le matériau.",
      invalid_preset: "Réglages de départ refusés. Vérifiez les valeurs du matériau.",
      duplicate_name: "Un profil porte déjà ce nom. Sélectionnez-le pour le modifier ou choisissez un autre nom.",
      stale_profile: "Ce profil a changé sur un autre appareil. Actualisez la liste et sélectionnez-le à nouveau.",
      not_found: "Ce profil n'existe plus. Actualisez la liste.",
      profile_limit: "La limite de 100 profils est atteinte.",
      invalid_profile: "Profil refusé. Vérifiez son nom et les réglages.",
      busy: "Moodle est occupé. Réessayez."
    };
    throw Error(errors[code] || (response.status === 404 ?
      "Route des profils introuvable. Installez local_appaccess 0.5.2-alpha et purgez les caches Moodle." :
      "Moodle : erreur HTTP " + response.status + "."));
  }
  if (!connected()) throw Error("Session expirée. Reconnectez-vous.");
  const data = await response.json();
  if (payload?.action === "save_preset") {
    const saved = validatePreset(data.preset);
    if (saved.id !== payload.preset || saved.revision !== payload.revision + 1) {
      throw Error("Enregistrement non confirmé. Actualisez les réglages de départ.");
    }
    return saved;
  }
  return validateListing(data);
}
async function refresh() {
  const previous = selectedRecord;
  const previousPreset = selectedPreset();
  profilesReady = false;
  await verifyAccess();
  let result;
  try { result = await exchange(); }
  catch (error) { clearProfiles(); throw error; }
  profiles = result.profiles;
  profilesReady = true;
  presets = result.presets || PRESETS;
  canManagePresets = result.canManagePresets === true;
  publicEnabled = result.publicPresets === true;
  if (previousPreset && selectedPreset()?.revision !== previousPreset.revision) {
    renderList("");
    note("Les réglages de départ ont changé. Vos valeurs sont conservées. Sélectionnez à nouveau le matériau pour appliquer la nouvelle version.");
    return;
  }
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
async function savePreset() {
  const preset = selectedPreset();
  if (!connected() || !profilesReady || !canManagePresets || !preset) return;
  const settings = readSettings(form);
  if (!confirm("Remplacer les réglages de départ pour « " + preset.name +
      " » pour " + audience() + " ? Les profils personnels resteront inchangés.")) return;
  const saved = await exchange({
    action: "save_preset", preset: preset.id, revision: preset.revision ?? 0, settings
  });
  presets = presets.map(p => p.id === saved.id ? saved : p);
  note("Réglages de départ enregistrés pour « " + saved.name + " ».");
}
async function save(action) {
  if (!profilesReady) throw Error("Actualisez la liste de vos réglages avant de les modifier.");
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
  if (!profilesReady) throw Error("Actualisez la liste de vos réglages avant de les supprimer.");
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
  const hadToken = !!token;
  try { await action(); } catch (error) {
    if (!token && (hadToken || action === callback)) await refreshPublic();
    note(error.message || "Opération impossible.", true);
  }
  finally { busy = false; updateControls(); }
}
select.addEventListener("change", choose);
form.elements.namedItem("burn").addEventListener("input", updateControls);
form.elements.namedItem("decalage_ouvertures").addEventListener("input", updateControls);
$("profil-connexion").addEventListener("click", () => run(login));
$("profil-deconnexion").addEventListener("click", () => run(async () => {
  clearConnection();
  await refreshPublic();
}));
$("profil-actualiser").addEventListener("click", () => run(token ? refresh : refreshPublic));
$("depart-enregistrer").addEventListener("click", () => run(savePreset));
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
  if (!busy && token && !validToken()) {
    run(async () => {
      clearConnection();
      await refreshPublic();
      note("Session Moodle expirée. Reconnectez-vous pour retrouver vos profils.");
    });
  }
}, 1000);
