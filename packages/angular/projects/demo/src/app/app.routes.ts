import type { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./home-page').then((m) => m.HomePage) },
  // Each player lives in its own lazy chunk so the bench measures what each one actually costs.
  { path: 'bench/kito', loadComponent: () => import('./bench-kito-page').then((m) => m.BenchKitoPage) },
  { path: 'bench/videogular', loadComponent: () => import('./bench-videogular-page').then((m) => m.BenchVideogularPage) },
  { path: '**', redirectTo: '' },
];
