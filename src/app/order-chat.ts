import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Message } from './order.model';

@Component({
  selector: 'wasla-order-chat',
  imports: [FormsModule],
  template: `
    <section class="panel flow-stack" aria-labelledby="chat-title">
      <h2 id="chat-title">{{ viewer() === 'customer' ? 'محادثة السواق' : 'محادثة العميل' }}</h2>
      <p class="muted">الرسائل تظهر للطرفين داخل معاينة الطلب.</p>
      <ul class="chat-list" aria-live="polite">
        @for (entry of messages(); track $index) {
          <li [class.from-customer]="entry.from === viewer()">
            <strong>{{ entry.from === viewer() ? 'أنت' : viewer() === 'driver' ? 'العميل' : driverName() }}</strong>
            <p>{{ entry.text }}</p>
          </li>
        } @empty { <li>لسه مفيش رسائل.</li> }
      </ul>
      @if (open()) {
        <form class="chat-form" (ngSubmit)="submit()" ngNativeValidate>
          <label class="field">{{ viewer() === 'customer' ? 'رسالتك للسواق' : 'رسالتك للعميل' }}
            <input name="message" [(ngModel)]="text" required maxlength="350">
          </label>
          <button class="button primary" type="submit" [disabled]="!text.trim()">أرسل الرسالة</button>
        </form>
      }
    </section>
  `,
})
export class OrderChat {
  readonly messages = input.required<Message[]>();
  readonly viewer = input.required<Message['from']>();
  readonly driverName = input('');
  readonly open = input(false);
  readonly sent = output<string>();
  protected text = '';

  protected submit(): void {
    if (!this.text.trim()) return;
    this.sent.emit(this.text.trim());
    this.text = '';
  }
}

