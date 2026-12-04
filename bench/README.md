# Banc d'essai : Videogular contre Kito Player

Le banc compare **un lecteur Videogular classique** (A = Videogular avec le MP4 d'origine) à
Kito Player sur le même MP4 (B), puis à Kito en HLS adaptatif (C). Les mesures sont prises sur les
mêmes vidéos, avec les mêmes réseaux simulés et le même collecteur (`kito-player-web/qoe`, branché sur le
`<video>` de chaque lecteur).

## Préparer

```sh
npm run build                                          # kito-player-web
npm run build -w @kito-player/angular-workspace        # ngx-kito-player
npm run demo:prod -w @kito-player/angular-workspace    # démo servie sur http://127.0.0.1:4311
```

Facultatif : créez `bench/videos.local.json` avec vos vraies vidéos. Ce fichier n'est jamais commité,
car une URL signée ou à jeton (Firebase Storage, par exemple) ouvre la vidéo à n'importe qui.

```json
[
  { "id": "cours-long", "label": "Cours > 30 min", "mp4": "https://firebasestorage.googleapis.com/…", "hls": "https://storage.googleapis.com/<bucket>/<id>/master.m3u8" }
]
```

Sans ce fichier, le banc utilise le clip synthétique de `/fixtures`.

## Lancer

```sh
node bench/run.mjs --quick                 # fumée : 1 vidéo, P0/P2/P3, 2 passages, 40 s
node bench/run.mjs                         # complet : toutes les vidéos, P0–P4, 7 passages, 90 s
node bench/run.mjs --cpu 4                 # appareil d'entrée de gamme (CPU ×4)
```

Les résultats sont écrits dans `bench/report.md`, avec les données brutes JSON et CSV dans
`bench/results/`.

## Profils réseau

| Profil | Débit descendant | Latence |
|---|---|---|
| P0 | illimité | 0 |
| P1 | 4 Mb/s | 80 ms |
| P2 | 1,5 Mb/s | 150 ms |
| P3 | 600 kb/s | 300 ms |
| P4 | alterne entre 3 Mb/s et 400 kb/s toutes les 15 s | 120 ms |

## Critères de remplacement

Kito ne remplace un lecteur Videogular en production que si toutes les conditions suivantes sont remplies :

1. **C contre A, sur P2, P3 et P4** :
   - temps jusqu'à la première image ≤ 0,7× ;
   - taux de rebuffering ≤ 0,3×, et ≤ 2 % en absolu sur P2 ;
   - latence de seek ≤ 0,6×.
2. **Sur P0** : temps jusqu'à la première image au plus 10 % plus lent que A, et images perdues < 0,5 %.
3. **B contre A** :
   - aucune tâche longue (> 50 ms) due au lecteur ;
   - latence d'interaction p75 < 100 ms ;
   - JavaScript chargé d'emblée ≤ celui de Videogular (JS + CSS + police).
4. **Sur P3** : Mo par minute regardée ≤ 0,5× A.
5. **Sur le terrain** : résultats confirmés sur un Android d'entrée de gamme, sur un vrai réseau mobile
   3G/4G (`chrome://inspect`, même collecteur).
6. **Parité YouTube** :
   - qualité, vitesse, aperçus au survol, raccourcis ;
   - mode cinéma, PiP, sous-titres, chapitres ;
   - reprise de lecture, gestes tactiles, écran de fin, statistiques.
