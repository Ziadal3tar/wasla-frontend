import { Component, inject, signal, Input, HostListener } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { AccountService, message } from './account.service';
import { AdminFrame } from './admin-frame';

const labels = {
  pending: 'قيد المراجعة',
  verified: 'معتمد',
  expired: 'منتهي الصلاحية',
  revoked: 'مسحوب',
  rejected: 'مرفوض',
  superseded: 'نسخة سابقة',
};
const reasons = {
  matched: 'المستند مطابق',
  invalid: 'المستند غير صالح',
  mismatch: 'بيانات غير مطابقة',
  unclear: 'الصورة غير واضحة',
  withdrawn: 'سحب الاعتماد بطلب صاحبه',
};
type Kind = 'identity' | 'license';
interface Entry {
  id: string;
  kind: Kind;
  revision: number;
  accountName?: string;
  submittedAt: string;
  state: keyof typeof labels;
  validUntil: string | null;
  reason: keyof typeof reasons | null;
}
@Component({
  selector: 'wasla-identity',
  imports: [FormsModule],
  templateUrl: './identity.html',
  styles: [
    `
      :host {
        display: block;
        max-width: 46rem;
        margin: auto;
        min-width: 0;
      }
      img {
        display: block;
        width: 100%;
        max-height: 60vh;
        object-fit: contain;
        border-radius: 1rem;
      }
      article {
        overflow-wrap: anywhere;
      }
      input,
      select {
        min-width: 0;
        max-width: 100%;
      }
      p,
      h2,
      h3 {
        margin: 0;
      }
      .state {
        color: var(--primary);
        font-weight: 700;
      }
    `,
  ],
})
export class Identity {
  @Input() review = false;
  auth = inject(AccountService);
  items = signal<Entry[]>([]);
  photo = signal<{ id: string; src: string } | null>(null);
  busy = signal(false);
  feedback = signal('');
  ready = signal(false);
  kind: Kind = 'identity';
  state: keyof typeof labels = 'pending';
  page = 1;
  more = false;
  labels = labels;
  reasons = reasons;
  until = '';
  reason = 'unclear';
  pending?: { file: File; attempt: string; previous: string | null };
  toTime = Date.parse;
  date = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium' });
  private generation = 0;
  ngOnInit() {
    void this.load();
  }
  @HostListener('window:pagehide')
  @HostListener('document:visibilitychange')
  close() {
    this.generation++;
    this.photo.set(null);
    this.until = '';
  }
  async load(note = '') {
    this.close();
    this.busy.set(true);
    this.ready.set(false);
    this.feedback.set(note);
    this.items.set([]);
    this.more = false;
    this.pending = undefined;
    try {
      if (this.review) {
        const result = await this.auth.call<{ rows: Entry[]; more: boolean }>(
          'admin/identity?state=' + this.state + '&page=' + this.page,
        );
        this.more = result.more;
        this.items.set(result.rows);
      } else {
        await this.auth.restore();
        this.items.set(await this.auth.call<Entry[]>('identity'));
      }
      this.ready.set(true);
    } catch (e) {
      this.feedback.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
  latest() {
    return this.items()
      .filter((x) => x.kind === this.kind)
      .sort((a, b) => b.revision - a.revision)[0];
  }
  choose(input: HTMLInputElement) {
    this.pending = undefined;
    this.feedback.set('');
    const file = input.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || !file.size || file.size > 2097152) {
      input.value = '';
      this.feedback.set('اختار صورة PNG أو JPEG بحد أقصى ٢ ميجابايت.');
      return;
    }
    this.pending = { file, attempt: crypto.randomUUID(), previous: this.latest()?.id ?? null };
  }
  async upload() {
    if (!this.pending || this.busy()) return;
    this.busy.set(true);
    this.feedback.set('');
    this.close();
    const { file, attempt, previous } = this.pending;
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      await this.auth.call('identity', { data, kind: this.kind, attempt, previous });
      await this.load('تم إرسال المستند. راجع حالته هنا.');
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 409) {
        this.pending = undefined;
        this.feedback.set('اتغيّرت النسخة. حدّث الحالة قبل رفع صورة تانية.');
      } else this.feedback.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
  async inspect(row: Entry) {
    this.close();
    this.busy.set(true);
    this.feedback.set('');
    const seq = this.generation;
    try {
      const { data } = await this.auth.call<{ data: string }>(
        (this.review ? 'admin/' : '') + 'identity/inspect',
        { id: row.id },
      );
      if (this.generation === seq && !document.hidden) {
        this.reason = row.state === 'verified' ? 'withdrawn' : 'unclear';
        this.photo.set({ id: row.id, src: 'data:image/jpeg;base64,' + data });
      }
    } catch (e) {
      this.feedback.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
  async decide(id: string, action: 'approve' | 'reject' | 'revoke') {
    if (this.busy() || this.photo()?.id !== id) return;
    this.busy.set(true);
    this.feedback.set('');
    const body =
      action === 'approve'
        ? { id, action, reason: 'matched', validUntil: this.until }
        : { id, action, reason: this.reason };
    try {
      await this.auth.call('admin/identity/decision', body);
      this.page = 1;
      await this.load('تم تسجيل القرار.');
    } catch (e) {
      this.close();
      this.feedback.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
}
@Component({
  selector: 'wasla-identity-review',
  imports: [AdminFrame, Identity],
  template: ` <div class="container flow-page">
    <wasla-admin-frame>
      <header class="flow-heading">
        <h1>مراجعة المستندات</h1>
        <p>كل فتح للصورة وكل قرار بيتسجّل باسمك. طابق البيانات وحدد تاريخ انتهاء المستند بدقة.</p>
      </header>
      <wasla-identity [review]="true" />
    </wasla-admin-frame>
  </div>`,
})
export class IdentityReview {}
