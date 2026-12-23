import { AppEnvironment } from './environment.model';

export * from './environment.model';

export const environment: AppEnvironment = {
  production: false,
  useMockBackend: false,
  backendProvider: 'express',
  apiBaseUrl: '/api',
  apiOrigin: 'http://localhost:3000',
};
