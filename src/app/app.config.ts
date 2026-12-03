import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withNavigationErrorHandler,
} from '@angular/router';
import { routes } from './app.routes';
import { Backend } from './core/backend';
import { demoMode } from './core/demo';
import { FirebaseBackend } from './core/firebase-backend';
import { LocalBackend } from './core/local-backend';
import { reloadIfStale } from './core/stale';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withNavigationErrorHandler((e) => void reloadIfStale(e.error, e.url)),
    ),
    {
      provide: Backend,
      useFactory: () => (demoMode() ? new LocalBackend() : new FirebaseBackend()),
    },
  ],
};
