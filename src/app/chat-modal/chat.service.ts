import { Injectable, signal } from '@angular/core';
import emailjs from '@emailjs/browser';
import { SITE_CONTACT_CONFIG } from '../shared/contact.config';

export interface ChatMessage {
  sender: 'studio' | 'user';
  name?: string;
  contact?: string;
  text: string;
  time: string;
}

const STORAGE_KEYS = {
  userName: 'violet_studio_user_name',
  userContact: 'violet_studio_user_contact',
} as const;

@Injectable({
  providedIn: 'root',
})
export class ChatService {
  private emailJsInitialized = false;

  readonly userName = signal<string>('');
  readonly userContact = signal<string>('');
  readonly currentMessage = signal<string>('');
  readonly isSending = signal<boolean>(false);
  readonly showValidationError = signal<boolean>(false);

  readonly whatsappUrl = SITE_CONTACT_CONFIG.messengers.whatsappUrl;

  readonly messages = signal<ChatMessage[]>([
    {
      sender: 'studio',
      text: 'Привіт! Я на зв’язку. Залиш своє ім’я, імейл та напиши запитання нижче — або переходь одразу у WhatsApp.',
      time: this.getCurrentTime(),
    },
  ]);

  initChat(): void {
    const publicKey = SITE_CONTACT_CONFIG.emailjs.publicKey;
    if (!this.emailJsInitialized && publicKey) {
      emailjs.init(publicKey);
      this.emailJsInitialized = true;
    }

    const savedName = this.readStorage(STORAGE_KEYS.userName);
    const savedContact = this.readStorage(STORAGE_KEYS.userContact);

    if (savedName) {
      this.userName.set(savedName);
    }
    if (savedContact) {
      this.userContact.set(savedContact);
    }
  }

  onFieldInput(): void {
    if (
      this.showValidationError() &&
      this.userName().trim() &&
      this.userContact().trim()
    ) {
      this.showValidationError.set(false);
    }
  }

  async sendMessage(onAfterUpdate?: () => void): Promise<void> {
    const name = this.userName().trim();
    const contact = this.userContact().trim();
    const text = this.currentMessage().trim();

    if (!text || this.isSending()) {
      return;
    }

    if (!name || !contact) {
      this.showValidationError.set(true);
      return;
    }

    this.showValidationError.set(false);
    this.isSending.set(true);

    this.writeStorage(STORAGE_KEYS.userName, name);
    this.writeStorage(STORAGE_KEYS.userContact, contact);

    this.messages.update((prev) => [
      ...prev,
      {
        sender: 'user',
        name,
        contact,
        text,
        time: this.getCurrentTime(),
      },
    ]);

    this.currentMessage.set('');
    onAfterUpdate?.();

    const { serviceId, templateId, toEmail } = SITE_CONTACT_CONFIG.emailjs;
    if (!serviceId || !templateId) {
      this.messages.update((prev) => [
        ...prev,
        {
          sender: 'studio',
          text: 'Повідомлення додано в чат, але поштова інтеграція ще не налаштована. Можеш написати мені у WhatsApp чи Signal нижче!',
          time: this.getCurrentTime(),
        },
      ]);
      this.isSending.set(false);
      onAfterUpdate?.();
      return;
    }

    const templateParams = {
      from_name: name,
      from_email: contact,
      message: text,
      to_email: toEmail,
    };

    try {
      await emailjs.send(serviceId, templateId, templateParams);

      this.messages.update((prev) => [
        ...prev,
        {
          sender: 'studio',
          text: 'Дякую! Твоє повідомлення успішно надіслано мені на пошту. Скоро відповім!',
          time: this.getCurrentTime(),
        },
      ]);
    } catch (error) {
      console.error('EmailJS error:', error);

      this.messages.update((prev) => [
        ...prev,
        {
          sender: 'studio',
          text: 'Повідомлення додано в чат, але сталася помилка при відправці на пошту. Можеш написати мені у WhatsApp чи Signal нижче!',
          time: this.getCurrentTime(),
        },
      ]);
    } finally {
      this.isSending.set(false);
      onAfterUpdate?.();
    }
  }

  private getCurrentTime(): string {
    return new Date().toLocaleTimeString('uk-UA', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  private readStorage(key: string): string | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, value: string): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ігноруємо помилки сховища
    }
  }
}
