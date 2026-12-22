import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthUser, getPermissionsForRole, UserRole } from '../../core/auth/auth.models';
import { HttpAuthService } from '../../core/auth/http-auth.service';
import { BlogComponent } from './blog.component';

type AuthenticatedUser = AuthUser & { role: Exclude<UserRole, 'guest'> };

function createUser(role: Exclude<UserRole, 'guest'>): AuthenticatedUser {
  return {
    id: `test_${role}`,
    name: `Test ${role}`,
    email: `${role}@example.test`,
    role,
  };
}

describe('Blog', () => {
  let component: BlogComponent;
  let fixture: ComponentFixture<BlogComponent>;

  const userSignal = signal<AuthUser | null>(null);
  const accessTokenSignal = signal<string | null>(null);
  const authModalMode = signal<'login' | 'register' | null>(null);
  const isProfileModalOpen = signal(false);

  const currentRole = computed<UserRole>(() => userSignal()?.role ?? 'guest');
  const permissions = computed(() => getPermissionsForRole(currentRole()));

  const httpAuthMock = {
    currentUser: userSignal.asReadonly(),
    accessToken: accessTokenSignal.asReadonly(),
    loading: signal(false).asReadonly(),
    error: signal<string | null>(null).asReadonly(),
    authModalMode,
    isProfileModalOpen,
    currentRole,
    permissions,
    isAuthenticated: computed(() => userSignal() !== null && !!accessTokenSignal()),
    isAdmin: computed(() => currentRole() === 'admin'),
    isDeveloper: computed(() => currentRole() === 'developer'),
    canComment: computed(() => permissions().canComment),
    canManagePosts: computed(() => permissions().canManagePosts),
    canModerateComments: computed(() => permissions().canModerateComments),
    canAccessDeveloperTools: computed(() => permissions().canAccessDeveloperTools),
    openModal: vi.fn((mode: 'login' | 'register') => {
      isProfileModalOpen.set(false);
      authModalMode.set(mode);
    }),
    closeModal: vi.fn(() => authModalMode.set(null)),
    openProfileModal: vi.fn(() => {
      if (userSignal()) {
        authModalMode.set(null);
        isProfileModalOpen.set(true);
      }
    }),
    closeProfileModal: vi.fn(() => isProfileModalOpen.set(false)),
    silentRefresh: vi.fn(() => of(false)),
    logout: vi.fn(() => {
      userSignal.set(null);
      accessTokenSignal.set(null);
      return of(void 0);
    }),
  };

  beforeEach(async () => {
    localStorage.clear();
    userSignal.set(null);
    accessTokenSignal.set(null);
    authModalMode.set(null);
    isProfileModalOpen.set(false);
    vi.clearAllMocks();

    await TestBed.configureTestingModule({
      imports: [BlogComponent],
      providers: [
        provideRouter([]),
        { provide: HttpAuthService, useValue: httpAuthMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BlogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should hide developer tools for guest role', async () => {
    userSignal.set(null);
    accessTokenSignal.set(null);
    fixture.detectChanges();
    await fixture.whenStable();

    const devPanel = fixture.nativeElement.querySelector(
      'app-developer-panel'
    ) as HTMLElement | null;
    const isHiddenOrEmpty =
      devPanel === null ||
      (devPanel.children.length === 0 && (devPanel.textContent?.trim() ?? '') === '');

    expect(isHiddenOrEmpty).toBe(true);
  });

  it('should render developer tools for developer role', async () => {
    userSignal.set(createUser('developer'));
    accessTokenSignal.set('test-access-token');
    fixture.detectChanges();
    await fixture.whenStable();

    const devPanel = fixture.nativeElement.querySelector('app-developer-panel');
    expect(devPanel).not.toBeNull();
  });
});
