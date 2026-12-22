import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthUser } from '../../../../../core/auth/auth.models';
import { HttpAuthService } from '../../../../../core/auth/http-auth.service';
import { PostCommentsComponent } from './post-comments';

describe('PostCommentsComponent', () => {
  let component: PostCommentsComponent;
  let fixture: ComponentFixture<PostCommentsComponent>;

  const currentUser = signal<AuthUser | null>(null);

  const httpAuthMock = {
    currentUser: currentUser.asReadonly(),
    openModal: vi.fn(),
  };

  beforeEach(async () => {
    currentUser.set(null);
    httpAuthMock.openModal.mockClear();

    await TestBed.configureTestingModule({
      imports: [PostCommentsComponent],
      providers: [
        { provide: HttpAuthService, useValue: httpAuthMock },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PostCommentsComponent);
    fixture.componentRef.setInput('postId', 1);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
