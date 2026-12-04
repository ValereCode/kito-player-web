# Kito Player — monorepo

A YouTube-style video player published on npm:

| Paquet | Dossier | Rôle |
|---|---|---|
| [`kito-player-web`](packages/core) | `packages/core` | Web Component `<kito-player>` en TypeScript pur, sans framework |
| [`ngx-kito-player`](packages/angular/projects/ngx-kito-player) | `packages/angular` | Wrapper Angular ≥ 20.1, standalone et zoneless ; contient aussi l'appli `demo`, qui sert de banc d'essai |

Les autres dossiers :
- `apps/playground` : démos Vite.
- `e2e` : tests Playwright, exécutés dans Chrome.
- `fixtures` : vidéos de test synthétiques, régénérables avec `npm run fixtures`.
- `bench` : comparaison Videogular / Kito.

## Développement

```sh
npm install
npm run fixtures          # une fois : génère /fixtures (ffmpeg-static, rien à installer)
npm run playground        # http://127.0.0.1:5180
npm test                  # Vitest
npm run build             # packages/core → dist
npm run size              # budget : ≤ 24 Ko gzip chargés d'emblée
npx playwright test       # e2e (Chrome installé)
npm run build -w @kito-player/angular-workspace   # ngx-kito-player → packages/angular/dist
npm run demo -w @kito-player/angular-workspace    # démo Angular sur :4310
```

## Banc d'essai (Videogular contre Kito)

`node bench/run.mjs` compare trois configurations sur les mêmes vidéos, sous des réseaux simulés :
- A : Videogular avec le MP4 ;
- B : Kito avec le même MP4 ;
- C : Kito en HLS.

Le résultat est écrit dans `bench/report.md`. Les URL de vos vidéos réelles se placent dans `bench/videos.local.json`, qui n'est jamais commité. Voir `bench/README.md`.

## Publication

```sh
npm run build && npm run build -w @kito-player/angular-workspace
npx publint packages/core && npx @arethetypeswrong/cli --pack packages/core
node scripts/release.mjs              # dry-run
node scripts/release.mjs --publish    # vraie publication (npm login + 2FA)
```

Licence MIT.
