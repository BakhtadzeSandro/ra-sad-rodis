import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./pages/join/join-page').then((m) => m.JoinPage),
  },
  {
    path: 'host',
    loadComponent: () => import('./pages/host/host-page').then((m) => m.HostPage),
  },
  {
    path: 's/:code',
    loadComponent: () => import('./pages/session/session-page').then((m) => m.SessionPage),
  },
  { path: '**', redirectTo: '' },
];
