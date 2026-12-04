# kito-player-web

## 0.1.0

First release.

### Lecture

- Web Component `<kito-player>` en Shadow DOM, sans dépendance à l'exécution à part hls.js, chargé à la
  demande.
- Lit le HLS avec hls.js en version *light* : menu Qualité « Auto (720p) », plafond de qualité selon la
  taille du lecteur et la densité de pixels, récupération après erreur.
- Bascule sur le HLS natif sur iPhone, et sur la source suivante en cas d'erreur fatale.

### Interface façon YouTube

- Barre de progression : aperçus storyboard au survol, segments par chapitre.
- Menu Paramètres : vitesse, qualité, sous-titres, chapitres, lecture en boucle, mode ambiant.
- Animations de lecture et pause, ondulation ±10 s, masquage automatique des contrôles.
- Mode cinéma, image dans l'image (PiP), plein écran.
- Écran de fin avec compte à rebours vers la vidéo suivante.

### Clavier et gestes

- Raccourcis clavier YouTube, en mode `focus` ou `page`.
- Gestes tactiles : double-tap pour avancer ou reculer de ±10 s, appui long pour lire en 2×.

### Personnalisation et mémoire

- Préférences mémorisées et reprise de la lecture là où elle s'était arrêtée.
- Interface en français et en anglais, thème modifiable avec les variables `--kito-*` et `::part()`.
- Media Session, statistiques avancées, menu contextuel.

### Mesure

- `kito-player-web/qoe` : collecteur de qualité d'expérience, utilisable sur n'importe quel `<video>`.
