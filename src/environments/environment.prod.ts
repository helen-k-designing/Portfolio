import { AppEnvironment } from './environment.model';

export * from './environment.model';

export const environment: AppEnvironment = {
  production: true,
  useMockBackend: false,
  backendProvider: 'express',
  apiBaseUrl: 'https://portfolio-api-sgri.onrender.com/api',
  apiOrigin: 'https://portfolio-api-sgri.onrender.com',
};
