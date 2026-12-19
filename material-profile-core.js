export const LIMITS = Object.freeze({
  thickness: [0.1, 100],
  burn: [0, 0.2],
  decalage_ouvertures: [0, 0.2],
  FingerJoint_finger: [0.5, 100],
  FingerJoint_space: [0.5, 100],
  FingerJoint_play: [0, 100],
  spacing: [0, 100]
});
export const FIELDS = Object.freeze([...Object.keys(LIMITS), "FingerJoint_style"]);
const base = Object.freeze({
  thickness: 3, FingerJoint_style: "rectangular", decalage_ouvertures: 0.1,
  FingerJoint_finger: 2, FingerJoint_space: 2, FingerJoint_play: 0, spacing: 0.5
});
// Valeurs de secours lorsque Moodle n'est pas disponible.
export const PRESETS = Object.freeze([
  { id: "isorel", name: "Isorel 3 mm", settings: Object.freeze({ ...base, burn: 0.085 }) },
  { id: "pmma", name: "PMMA 3 mm", settings: Object.freeze({ ...base, burn: 0.075 }) }
]);
export function validateSettings(settings) {
  if (!settings || typeof settings !== "object" || Object.keys(settings).length !== FIELDS.length ||
      !["rectangular", "springs"].includes(settings.FingerJoint_style)) {
    throw Error("Réglages de matériau invalides.");
  }
  const clean = { FingerJoint_style: settings.FingerJoint_style };
  for (const [field, [min, max]] of Object.entries(LIMITS)) {
    const value = settings[field];
    if (!Number.isFinite(value) || value < min || value > max ||
        (field === "decalage_ouvertures" && Math.abs(value * 100 - Math.round(value * 100)) > 1e-8)) {
      if (field === "burn") throw Error("La compensation laser doit être comprise entre 0 et 0,2 mm.");
      if (field === "decalage_ouvertures") throw Error("Surplus d’ouverture de 0 à 0,20 mm par côté, par pas de 0,01 mm.");
      throw Error("Vérifiez le réglage « " + field + " » (valeur " + min + " à " + max + ").");
    }
    clean[field] = value;
  }
  return clean;
}
export function readSettings(form) {
  const values = {};
  for (const field of FIELDS) {
    const control = form.elements.namedItem(field);
    values[field] = field === "FingerJoint_style" ? control.value : control.valueAsNumber;
  }
  return validateSettings(values);
}
export function applySettings(form, settings) {
  const clean = validateSettings(settings);
  for (const field of FIELDS) form.elements.namedItem(field).value = String(clean[field]);
}
export function validateName(name) {
  const clean = name.trim();
  if (!clean || Array.from(clean).length > 80 || /[\p{C}<>]/u.test(clean)) {
    throw Error("Indiquez un nom de profil valide (80 caractères maximum).");
  }
  return clean;
}
export function validatePreset(item) {
  const original = PRESETS.find(p => p.id === item?.id);
  if (!original || !Number.isSafeInteger(item.revision) || item.revision < 1) {
    throw Error("Réglage de départ invalide.");
  }
  return { ...original, revision: item.revision, settings: validateSettings(item.settings) };
}
function mergePresets(items) {
  if (!Array.isArray(items) || items.length > PRESETS.length) throw Error("Réglages de départ invalides.");
  const updates = items.map(item => {
    // Compatibilité avec les deux anciennes valeurs communes avant la mise à jour Moodle.
    const settings = { ...item?.settings };
    const burn = settings.burn;
    if ((item?.id === "isorel" && burn === 0.85) || (item?.id === "pmma" && burn === 0.75)) {
      settings.burn = PRESETS.find(p => p.id === item.id).settings.burn;
    }
    // Plafonner seulement à la lecture des anciens réglages communs.
    const max = LIMITS.decalage_ouvertures[1];
    if (Number.isFinite(settings.decalage_ouvertures) && settings.decalage_ouvertures > max) {
      settings.decalage_ouvertures = max;
    }
    return validatePreset({ ...item, settings });
  });
  if (new Set(updates.map(item => item.id)).size !== updates.length) throw Error("Réglages de départ en double.");
  return PRESETS.map(p => updates.find(item => item.id === p.id) || p);
}
export function validatePublicPresets(data) {
  // La réponse publique ne doit jamais fournir de profils ni de droits.
  if (!data || !Object.hasOwn(data, "presets") || Object.keys(data).length !== 1) {
    throw Error("Réponse publique invalide.");
  }
  return mergePresets(data.presets);
}
export function validateListing(data) {
  if (!data || !Array.isArray(data.profiles) || data.profiles.length > 100) throw Error("Réponse Moodle invalide.");
  const ids = new Set();
  const profiles = data.profiles.map(p => {
    if (!p || !Number.isSafeInteger(p.id) || p.id <= 0 || ids.has(p.id) ||
        !Number.isSafeInteger(p.revision) || p.revision <= 0 || typeof p.name !== "string") {
      throw Error("Réponse Moodle invalide.");
    }
    ids.add(p.id);
    const profile = { id: p.id, revision: p.revision, name: validateName(p.name) };
    // Les anciens profils restent modifiables. Les champs à corriger seront vidés à la sélection.
    const settings = { ...p.settings };
    if (Number.isFinite(settings.burn) && settings.burn > LIMITS.burn[1]) {
      profile.invalidBurn = settings.burn;
      settings.burn = 0;
    }
    if (Number.isFinite(settings.decalage_ouvertures) && settings.decalage_ouvertures > LIMITS.decalage_ouvertures[1]) {
      profile.invalidSurplus = settings.decalage_ouvertures;
      settings.decalage_ouvertures = 0;
    }
    profile.settings = validateSettings(settings);
    return profile;
  });
  if (data.selected !== null && !ids.has(data.selected)) throw Error("Réponse Moodle invalide.");
  const listing = { profiles, selected: data.selected };
  // Older plugins only return personal profiles. Never infer administrator rights.
  if (data.presets !== undefined) {
    listing.presets = mergePresets(data.presets);
    listing.publicPresets = data.publicPresets === true;
    listing.canManagePresets = data.canManagePresets === true;
  }
  return listing;
}
