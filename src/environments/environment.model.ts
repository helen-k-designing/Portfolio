export type BackendProvider = 'local' | 'express' | 'firebase' | 'supabase';

export interface AppEnvironment {
  production: boolean;
  useMockBackend: boolean;
  backendProvider: BackendProvider;
  apiBaseUrl: string;
  apiOrigin?: string;
}
