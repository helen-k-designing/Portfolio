import {
  Component,
  DestroyRef,
  EventEmitter,
  Output,
  ViewChild,
  ElementRef,
  OnInit,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatService } from './chat.service';

export type { ChatMessage } from './chat.service';

@Component({
  selector: 'app-chat-modal',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './chat-modal.component.html',
  styleUrls: [
    './chat-modal.component.css',
    './chat-modal-mobile.css',
  ],
})
export class ChatModalComponent implements OnInit {
  @Output() close = new EventEmitter<void>();
  @ViewChild('scrollContainer') private scrollContainer?: ElementRef<HTMLElement>;

  private readonly destroyRef = inject(DestroyRef);
  readonly chatService = inject(ChatService);

  private scrollTimerId: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.scrollTimerId !== null) {
        clearTimeout(this.scrollTimerId);
        this.scrollTimerId = null;
      }
    });
  }

  ngOnInit(): void {
    this.chatService.initChat();
  }

  onClose(): void {
    this.close.emit();
  }

  onSend(): void {
    void this.chatService.sendMessage(() => this.scrollToBottom());
  }

  private scrollToBottom(): void {
    if (this.scrollTimerId !== null) {
      clearTimeout(this.scrollTimerId);
    }

    this.scrollTimerId = setTimeout(() => {
      this.scrollTimerId = null;
      try {
        const el = this.scrollContainer?.nativeElement;
        if (el) {
          el.scrollTop = el.scrollHeight;
        }
      } catch {
        // Ігноруємо помилки прокрутки
      }
    }, 100);
  }
}
