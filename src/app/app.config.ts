import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { Backend } from './core/backend';
import { LocalBackend } from './core/local-backend';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    // Demo mode until the Firebase project exists: data stays in this browser.
    { provide: Backend, useClass: LocalBackend },
  ],
};
