import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { ChatModalComponent } from './chat-modal.component';
import { ChatMessage, ChatService } from './chat.service';

describe('ChatModalComponent', () => {
  let component: ChatModalComponent;
  let fixture: ComponentFixture<ChatModalComponent>;

  const chatServiceMock = {
    userName: signal(''),
    userContact: signal(''),
    currentMessage: signal(''),
    isSending: signal(false),
    showValidationError: signal(false),
    whatsappUrl: '',
    messages: signal<ChatMessage[]>([]),
    initChat: vi.fn(),
    onFieldInput: vi.fn(),
    sendMessage: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    chatServiceMock.initChat.mockClear();
    chatServiceMock.onFieldInput.mockClear();
    chatServiceMock.sendMessage.mockClear();

    await TestBed.configureTestingModule({
      imports: [ChatModalComponent],
      providers: [{ provide: ChatService, useValue: chatServiceMock }],
    }).compileComponents();

    fixture = TestBed.createComponent(ChatModalComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
