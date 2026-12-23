export type UserRole = 'guest' | 'user' | 'admin' | 'developer';

export interface RolePermissions {
  readonly canComment: boolean;
  readonly canManagePosts: boolean;
  readonly canModerateComments: boolean;
  readonly canAccessDeveloperTools: boolean;
}

export const ROLE_PERMISSIONS: Readonly<Record<UserRole, RolePermissions>> = Object.freeze({
  guest: Object.freeze({
    canComment: false,
    canManagePosts: false,
    canModerateComments: false,
    canAccessDeveloperTools: false,
  }),
  user: Object.freeze({
    canComment: true,
    canManagePosts: false,
    canModerateComments: false,
    canAccessDeveloperTools: false,
  }),
  admin: Object.freeze({
    canComment: true,
    canManagePosts: true,
    canModerateComments: true,
    canAccessDeveloperTools: false,
  }),
  developer: Object.freeze({
    canComment: true,
    canManagePosts: true,
    canModerateComments: true,
    canAccessDeveloperTools: true,
  }),
});

export function getPermissionsForRole(role: UserRole | string | null | undefined): RolePermissions {
  if (!role || !(role in ROLE_PERMISSIONS)) {
    return ROLE_PERMISSIONS.guest;
  }

  return ROLE_PERMISSIONS[role as UserRole];
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  emailVerified?: boolean;
  firstName?: string;
  lastName?: string;
  birthDate?: string;
  bio?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse extends AuthTokens {
  user: AuthUser;
}

export interface ProfileResponse {
  user: AuthUser;
}

export interface ProfileUpdateRequest {
  firstName: string;
  lastName: string;
  birthDate?: string;
  bio?: string;
}

export interface PasswordChangeRequest {
  currentPassword: string;
  newPassword: string;
}

export interface RegisterResponse {
  requiresEmailVerification: boolean;
  email: string;
  message?: string;
}

export interface VerifyEmailRequest {
  email: string;
  code: string;
}

export interface ResendVerificationRequest {
  email: string;
}

export interface VerificationResponse {
  ok?: boolean;
  sent?: boolean;
  verificationMode?: 'stub' | 'disabled' | 'live';
  verificationReason?: string | null;
  resendAvailableAt?: number;
  message?: string;
}
