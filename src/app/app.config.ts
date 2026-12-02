import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { Backend } from './core/backend';
import { FirebaseBackend } from './core/firebase-backend';
import { LocalBackend } from './core/local-backend';

/**
 * Demo mode keeps everything in this browser — handy for trying the app without touching real data.
 * Open any page with ?demo=1 to turn it on, ?demo=0 to turn it off.
 */
function demoMode(): boolean {
  const KEY = 'rsr:demo';
  const param = new URLSearchParams(location.search).get('demo');
  if (param === '1') localStorage.setItem(KEY, '1');
  if (param === '0') localStorage.removeItem(KEY);
  return localStorage.getItem(KEY) === '1';
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    {
      provide: Backend,
      useFactory: () => (demoMode() ? new LocalBackend() : new FirebaseBackend()),
    },
  ],
};
