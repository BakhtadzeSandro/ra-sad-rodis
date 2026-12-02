import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'host' },
  {
    path: 'host',
    title: 'პაკეტის ატვირთვა — რა? სად? როდის?',
    loadComponent: () => import('./pages/host/host-page').then((m) => m.HostPage),
  },
  { path: '**', redirectTo: '' },
];
