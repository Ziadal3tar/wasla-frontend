import { Component, signal, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccountService, message } from './account.service';
type Data = {
  rows: { id: string; device: string | null; expires: string; current: boolean }[];
  verified: boolean;
  phoneEnabled: boolean;
};
@Component({
  selector: 'wasla-devices',
  imports: [FormsModule],
  template: ` <details class="panel flow-stack" (toggle)="open($event)">
    <summary>الأجهزة وأمان الحساب</summary>
    @if (info(); as d) {
      @for (r of d.rows; track r.id) {
        <div class="compact-row">
          <span>{{ r.device || 'جلسة سابقة' }} · تنتهي {{ date(r.expires) }}</span>
          @if (r.current) {
            <strong>الجهاز الحالي</strong>
          } @else {
            <button class="text-link" [disabled]="busy()" (click)="run('revoke', { id: r.id })">
              إنهاء الجلسة
            </button>
          }
        </div>
      }
      @if (d.rows.length > 1) {
        <button class="button secondary" [disabled]="busy()" (click)="run('revoke', {})">
          الخروج من الأجهزة الأخرى
        </button>
      }
      @if (d.phoneEnabled && !d.verified) {
        <button class="button secondary" [disabled]="busy()" (click)="run('phone', {})">
          إرسال رمز توثيق الهاتف
        </button>
        <label class="field">رمز الهاتف<input [(ngModel)]="code" inputmode="numeric" maxlength="8" /></label>
        <button class="button primary" [disabled]="busy() || !code" (click)="run('phone', { code })">
          تأكيد الهاتف
        </button>
      }
    }
    @if (note()) {
      <p role="status">{{ note() }}</p>
    }
  </details>`,
})
export class Devices {
  auth = inject(AccountService);
  info = signal<Data | null>(null);
  busy = signal(false);
  note = signal('');
  code = '';
  date(s: string) {
    return new Date(s).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' });
  }
  open(e: Event) {
    if ((e.target as HTMLDetailsElement).open) void this.run();
  }
  async run(path?: string, data?: { id?: string; code?: string }) {
    if (this.busy()) return;
    this.busy.set(true);
    this.note.set('');
    try {
      if (path) await this.auth.call('security/' + path, data);
      this.info.set(await this.auth.call<Data>('security/devices'));
      if (path === 'phone') {
        if (data?.code) {
          this.code = '';
          location.reload();
        } else this.note.set('تم طلب الرمز.');
      }
    } catch (e) {
      this.info.set(null);
      this.note.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
}
