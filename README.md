# Générateur de photophores dans le navigateur (Boxes.py + GitHub Pages)

Cette page fait tourner un générateur dérivé de **ABox** de [Boxes.py](https://github.com/florianfesti/boxes)
directement dans le navigateur, grâce à [Pyodide](https://pyodide.org) (Python compilé en WebAssembly).
GitHub Pages ne sert que des fichiers statiques : tout le calcul se fait chez le visiteur.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | la page, le formulaire et le code JavaScript du générateur |
| `material-profiles.js` | gestion des profils et connexion OAuth 2 Moodle |
| `material-profile-core.js` | validation et application des réglages de matériau |
| `moodle-config.js` | paramètres publics du client OAuth 2 Moodle |
| `boxes.zip` | le code Python de Boxes (cœur + générateur ABox) |
| `LICENSE.txt` | licence GPL v3 de Boxes.py |
| `construire_zip.py` | script pour régénérer `boxes.zip` depuis le dépôt officiel |
| `ajouts/photophore.py` | générateur « Photophore » : parois pleines, avec option d’empilage |
| `ajouts/svgimport.py` | lecture des fichiers SVG (chemins, rectangles, cercles, ellipses, lignes, polygones, `<use>`) |

## Utilisation

Réglez les dimensions, l’épaisseur du matériau et la compensation de découpe.

La **compensation laser** est limitée à 0,2 mm inclus, avec une saisie au millième de millimètre. Les valeurs de départ sont de 0,085 mm pour l’Isorel 3 mm et de 0,075 mm pour le PMMA 3 mm. Les réglages manuels commencent à 0,1 mm.

Avant la mise à jour du plugin Moodle, Photophore corrige à la lecture les valeurs communes de 0,85 mm pour l’Isorel et de 0,75 mm pour le PMMA. Les autres paramètres sont conservés. Si un ancien profil personnel dépasse le plafond, saisissez la bonne compensation dans le champ laissé vide, puis cliquez sur **Mettre à jour**.

Cochez **Rendre le photophore empilable** pour ajouter des pieds et des encoches complémentaires.
Choisissez le style des doigts **Rectangulaire** ou **À ressorts** juste en dessous.

Dans **Réglages avancés**, le champ **Surplus d’ouverture en bas des parois** règle le décalage extérieur de chaque côté des mortaises du fond, de 0 à **0,20 mm par côté** inclus, par pas de 0,01 mm. Au maximum, la largeur et la hauteur augmentent chacune de 0,40 mm. Le schéma compare le contour initial en pointillés au contour agrandi. La valeur au centre indique le surplus par côté.
La valeur par défaut de 0,1 mm augmente la largeur et la hauteur de 0,2 mm chacune, sans déplacer le centre ni modifier les doigts du fond. La compensation laser reste active. Saisissez 0 pour retrouver le tracé initial.

Si le surplus dépasse 0,20 mm, corrigez le champ pour réactiver la génération du SVG et l’enregistrement des profils. Un ancien profil personnel hors limite reste accessible et le champ à corriger est vidé. Les anciens réglages communs au-dessus de la limite sont plafonnés à la lecture.

Cliquez sur **Générer** pour actualiser l’aperçu, puis sur **Télécharger le SVG** pour enregistrer le plan de découpe.

### Tester l’assemblage

Dans **Plan de découpe**, choisissez le contenu du SVG.

- **Photophore seul** produit les quatre parois et le fond. C’est le choix par défaut.
- **Photophore + test** ajoute deux petites pièces rouges à côté du fond.
- **Test seul** permet de découper uniquement ces deux pièces dans une chute du matériau choisi.

Les deux modes avec test actualisent automatiquement le tracé après chaque réglage. Les pièces utilisent le même style de doigts, la même épaisseur, la même compensation laser, le même jeu et le même surplus que le photophore.

Découpez les tracés rouges à l’échelle 1:1, puis faites deux essais avec les mêmes pièces.

1. **Entre deux parois** — Emboîtez les deux bords crénelés à angle droit. Ajustez le jeu des doigts si nécessaire.
2. **Entre le fond et une paroi** — Séparez les pièces et insérez les deux mêmes doigts dans les ouvertures. Augmentez le surplus si l’assemblage est trop serré ou réduisez-le s’il est trop lâche. Ce réglage ne modifie pas les bords crénelés.

Le lecteur SVG autonome (`ajouts/svgimport.py`) ignore automatiquement les rectangles de fond détectés autour des motifs.

## Profils de matériaux

Dans **Profil de matériau**, le groupe **Mes réglages** rassemble vos profils enregistrés. **Actualiser** recharge la liste depuis Moodle en conservant les valeurs du formulaire, sans les enregistrer.

Les **Réglages de départ** comprennent Isorel 3 mm et PMMA 3 mm. Photophore charge les valeurs communes de Moodle dès l’ouverture, même sans connexion. Sélectionnez le matériau pour appliquer ces réglages. Si un matériau n’a pas encore été enregistré ou si Moodle est indisponible, Photophore propose ses valeurs intégrées. Vérifiez l’assemblage sur une chute avant de découper le photophore.

Sans connexion, **Actualiser** relit uniquement les valeurs publiques. La requête GET vers `/local/appaccess/photophore_presets.php` ne transmet ni cookie ni jeton. L’application vérifie les paramètres reçus et ignore toute réponse comportant une liste de profils ou des droits. Une réponse invalide ou un délai dépassant quatre secondes entraîne le retour aux valeurs intégrées.

1. Sélectionnez un modèle, puis ajustez l'épaisseur, la compensation, le style des doigts et les réglages avancés.
2. Connectez-vous à Moodle, donnez un nom aux réglages et cliquez sur **Créer**.
3. Sélectionnez un profil enregistré pour appliquer ses valeurs. **Mettre à jour** remplace les réglages du profil sélectionné, **Supprimer** le retire de Moodle.
4. Cliquez sur **Générer** après avoir changé de profil. Dimensions, mode intérieur/extérieur et empilage restent indépendants du matériau.

Les profils Moodle sont personnels et accessibles depuis un autre ordinateur après connexion au même compte.
Le générateur et les modèles restent publics et utilisables sans authentification. Aucun profil personnel n'est enregistré localement. Comme Gestion de classe, le jeton OAuth temporaire est conservé uniquement dans la session de l'onglet (sessionStorage), jamais dans localStorage.
Le Client ID public peut être mémorisé localement tant qu'il n'est pas renseigné dans le dépôt. Après un rechargement, l'application revérifie les droits et recharge les profils si le jeton de l'onglet est encore valide.

### Modifier les réglages de départ

1. Connectez-vous avec un compte administrateur du site Moodle autorisé à accéder à Photophore.
2. Dans **Réglages de départ**, sélectionnez **Isorel 3 mm** ou **PMMA 3 mm**.
3. Ajustez les paramètres du matériau, puis cliquez sur **Enregistrer les réglages de départ** et confirmez. Le nom du matériau est fixe. Les dimensions du projet, le mode intérieur/extérieur et l’empilage restent indépendants.
4. Les autres utilisateurs retrouvent les valeurs à la prochaine ouverture, même sans connexion, ou après **Actualiser**. Sélectionnez de nouveau le matériau pour charger ses valeurs. Les profils personnels restent inchangés.

Le serveur vérifie les droits à chaque enregistrement et refuse une révision obsolète. Le bouton reste masqué avec les versions du plugin antérieures à 0.4.0-alpha. Les deux portées OAuth existantes sont conservées.

### Configuration de Moodle (5.3)

- Installer la mise à jour `local_appaccess` **0.5.2-alpha** (limites de compensation et de surplus) sans désinstaller l'ancienne version, terminer la mise à niveau et purger les caches.
- Si le client Photophore existe déjà, conserver sa configuration. Vérifier que l’application est active et que son URL correspond à l’adresse de GitHub Pages. Le gestionnaire affiche un lien de contrôle des réglages publics.
- Pour une première installation, créer un client OAuth 2 **Public** dédié à Photophore, Authorization Code avec PKCE obligatoire, URL de retour exacte : `https://techno-melh-xyz.github.io/photophore/`. Autoriser les deux scopes `local_appaccess:check` et `local_appaccess:profiles`. Le premier vérifie le droit d'accès exactement comme Gestion de classe, le second donne accès aux profils personnels. Ne pas utiliser le client de Gestion de classe.
- Dans le **Gestionnaire des applications externes**, ajouter l'application : nom Photophore, identifiant `photophore`, URL ci-dessus, Client ID du nouveau client, rôles ou comptes autorisés, état actif.
- Les URL OAuth et API de `moodle-config.js` sont celles utilisées par la plateforme techno-melh ; vérifier les URL réelles affichées par le plugin, notamment si le routeur utilise `r.php`.
- Renseigner le Client ID public dans `moodle-config.js` pour tous les ordinateurs, ou saisir ce même ID dans **Configuration Moodle** de l'application sur chaque navigateur. Aucun secret client dans GitHub.
- Tester la lecture, création, modification et suppression ainsi que l'isolation des profils entre deux utilisateurs. Si la vérification des droits reçoit HTTP 403, contrôler l'identifiant photophore, son état actif, les rôles, le Client ID et le scope check. Si la vérification réussit mais que l'API des profils reçoit HTTP 403, contrôler le scope profiles, purger les caches et se reconnecter pour renouveler le jeton.

Tests unitaires JavaScript : `node --test tests/*.test.mjs` (Node.js récent). L'installation réelle Moodle doit encore être validée.

Pour vérifier les tracés de test avec le générateur intégré à `boxes.zip`, exécuter `python3 tests/test_assemblage.py` avec Python 3.12 ou ultérieur et les dépendances `affine>=3.0.1`, `shapely`, `qrcode` et `typing-extensions`.

## Mise en ligne

1. Créez un dépôt sur GitHub et déposez-y ces fichiers à la racine.
2. *Settings → Pages → Build and deployment* : source **Deploy from a branch**, branche `main`, dossier `/ (root)`.
3. Après une minute, la page est disponible sur `https://VOTRE-NOM.github.io/NOM-DU-DEPOT/`.

## Tester chez soi

Ouvrir `index.html` directement ne fonctionne pas (le navigateur bloque `fetch` en `file://`).
Lancer plutôt un petit serveur local :

```
python3 -m http.server 8000
```

puis ouvrir http://localhost:8000.

## Ajouter d'autres boîtes

Le formulaire est écrit à la main pour ABox. Pour un autre générateur :

1. ajouter son fichier dans la liste `generateurs` de `construire_zip.py` et relancer le script (`python3 construire_zip.py boxes`, avec le dépôt cloné à côté) ;
2. dans `index.html`, adapter l'import dans `CODE_PYTHON` et les champs du formulaire.
   La liste des paramètres d'un générateur s'obtient avec `python3 -c "from boxes.generators.xxx import Xxx; b=Xxx(); print([a.dest for a in b.argparser._actions])"`.

## Remarques

- Le premier chargement est long (Pyodide, shapely, numpy), les suivants sont rapides grâce au cache.
- `qrcode` est installé depuis PyPI au chargement (`micropip`), donc une connexion internet est nécessaire.
- La version de Pyodide est fixée dans `index.html` (`v314.0.8`). Pour la mettre à jour, changer l'adresse du script.
- Licence : Boxes.py est sous GPL v3. Ce dépôt doit donc rester sous GPL v3 et conserver la mention de l'auteur.
