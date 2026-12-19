// Paramètres publics du client OAuth 2 de Photophore. Ne jamais ajouter de secret.
export const moodleConfig = Object.freeze({
  // Après création du client Moodle, renseigner ici son Client ID pour tous les navigateurs.
  // Si cette valeur reste vide, il peut être renseigné dans l'interface, sur chaque navigateur.
  clientId: "f53f1abd73521c7895ed8c509f7913b3",
  authorize: "https://enseignement.techno-melh.xyz/oauth2/authorize",
  token: "https://enseignement.techno-melh.xyz/oauth2/token",
  check: "https://enseignement.techno-melh.xyz/api/rest/v2/local_appaccess/check/photophore",
  profiles: "https://enseignement.techno-melh.xyz/api/rest/v2/local_appaccess/profiles/photophore",
  publicPresets: "https://enseignement.techno-melh.xyz/local/appaccess/photophore_presets.php",
  redirectUri: "https://techno-melh-xyz.github.io/photophore/",
  scope: "local_appaccess:check local_appaccess:profiles",
  app: "photophore"
});
