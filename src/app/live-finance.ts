import { Component, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AccountService, message } from './account.service';
import { dateTime, piasters, asPiasters, phoneNumber } from './demo';
import { SERVICES, ServiceKind } from './order.model';

type Balance = {
  id: string;
  name: string;
  phone: string;
  rides: number;
  parcels: number;
  shopping: number;
  debt: number;
  paid: number;
  commissions: number;
  corrections: number;
  limit: number;
};
type Method = { id: number; channel: 'bank' | 'wallet'; destination: string; label: string };
type Entry = {
  kind: 'commission' | 'payment' | 'correction';
  service: ServiceKind | null;
  id: number;
  amount: number;
  actor: string | null;
  postedAt: string;
  reason: string | null;
  commissionId: number | null;
  settlementId: number | null;
};
type Settlement = Method & {
  driverId: string;
  name: string;
  kind: 'partial' | 'full';
  amount: number;
  reference: string | null;
  submittedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  reason: string | null;
  actor: string | null;
  decidedAt: string | null;
  verifiedReference: string | null;
};
type Page<T> = { rows: T[]; more: boolean };
type Statement = {
  balance: Balance;
  method: Method | null;
  entries: Page<Entry>;
  settlements: Page<Settlement>;
};
type Queue = Page<Settlement>;
type Drivers = Page<Balance> & { method: Method | null };
type Review = { balance: Balance; settlement: Settlement };
type Pending = { path: string; body: object; notice: string };

@Component({
  selector: 'wasla-live-finance',
  imports: [FormsModule, RouterLink],
  templateUrl: './live-finance.html',
  styles: [
    ':host{display:block;overflow-wrap:anywhere} img{max-width:100%;max-height:480px;object-fit:contain} fieldset{min-width:0}',
  ],
})
export class LiveFinance {
  readonly mode = input.required<string>();
  readonly recordId = input('');
  protected auth = inject(AccountService);
  protected drivers = signal<Drivers | null>(null);
  protected review = signal<Review | null>(null);
  protected queue = signal<Queue | null>(null);
  protected report = signal<Statement | null>(null);
  protected busy = signal(false);
  protected error = signal('');
  protected success = signal('');
  protected retry = signal<Pending | null>(null);
  protected services = SERVICES;
  protected date = dateTime;
  protected money = piasters;
  protected remaining = (b: Balance) => Math.max(b.limit - b.debt, 0);
  protected statusLabels = { pending: 'قيد المراجعة', approved: 'معتمدة', rejected: 'مرفوضة' };
  protected kinds = { commission: 'عمولة طلب', payment: 'سداد معتمد', correction: 'تصحيح' };
  protected q = '';
  protected number = '';
  protected status = '';
  protected page = 0;
  protected requests = 0;
  protected channel = 'wallet';
  protected destination = this.auth.portfolio() ? 'WASLA-DEMO' : '';
  protected label = this.auth.portfolio() ? 'وسيلة تجريبية فقط' : '';
  protected type = 'partial';
  protected amount: number | null = null;
  protected reference = '';
  protected file: File | null = null;
  protected confirmed = false;
  protected reason = '';
  protected verified = '';
  protected selected = signal<Entry | null>(null);
  protected correction: number | null = null;
  private generation = 0;
  ngOnChanges() {
    this.page = this.requests = 0;
    this.error.set('');
    this.success.set('');
    this.retry.set(null);
    this.drivers.set(null);
    this.review.set(null);
    this.queue.set(null);
    this.report.set(null);
    this.selected.set(null);
    this.reason = '';
    this.confirmed = false;
    this.verified = '';
    void this.load();
  }
  private async read(run: number) {
    const id = this.recordId(),
      mode = this.mode();
    const query = '?page=' + this.page + '&q=' + encodeURIComponent(this.q.trim());
    if (mode === 'driver' || (mode === 'finance' && id)) {
      const url = mode === 'driver' ? 'driver/finance' : 'admin/finance/' + encodeURIComponent(id);
      const data = await this.auth.call<Statement>(url + '?page=' + this.page + '&requests=' + this.requests);
      if (run === this.generation) this.report.set(data);
    } else if (mode === 'finance') {
      const data = await this.auth.call<Drivers>('admin/finance' + query);
      if (run === this.generation) this.drivers.set(data);
    } else if (id) {
      const data = await this.auth.call<Review>('admin/settlements/' + encodeURIComponent(id));
      if (run === this.generation) {
        this.review.set(data);
        this.verified = data.settlement.reference ?? '';
      }
    } else {
      const data = await this.auth.call<Queue>(
        'admin/settlements' +
          query +
          (this.number ? '&number=' + encodeURIComponent(phoneNumber(this.number)) : '') +
          (this.status ? '&status=' + this.status : ''),
      );
      if (run === this.generation) this.queue.set(data);
    }
  }
  protected async load(page = this.page, requests = this.requests) {
    this.page = page;
    this.requests = requests;
    this.busy.set(true);
    this.error.set('');
    const run = ++this.generation;
    try {
      await this.read(run);
    } catch (e) {
      if (run === this.generation) this.error.set(message(e));
    } finally {
      if (run === this.generation) this.busy.set(false);
    }
  }
  protected async send(attempt: Pending) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.success.set('');
    this.retry.set(null);
    const run = ++this.generation;
    try {
      const result = await this.auth.call<{ id: number }>(attempt.path, attempt.body);
      if (run !== this.generation) return;
      this.success.set(attempt.notice + ' #' + result.id);
      this.selected.set(null);
      this.reason = '';
      this.confirmed = false;
      this.correction = null;
      this.file = null;
      this.amount = null;
      this.reference = '';
      this.page = 0;
      this.requests = 0;
    } catch (e) {
      if (run !== this.generation) return;
      if (e instanceof HttpErrorResponse && (e.status === 0 || e.status >= 500)) {
        this.retry.set(attempt);
        this.error.set('تعذّر التأكد من الحفظ. أعد نفس المحاولة دون تكرار الحركة.');
        this.busy.set(false);
        return;
      }
      this.error.set(message(e));
    }
    try {
      await this.read(run);
    } catch (e) {
      if (run === this.generation) this.error.set(message(e));
    } finally {
      if (run === this.generation) this.busy.set(false);
    }
  }
  protected saveMethod() {
    void this.send({
      path: 'admin/collection',
      body: { label: this.label, channel: this.channel, destination: this.destination },
      notice: 'تم ضبط وسيلة التحصيل',
    });
  }
  protected choose(input: HTMLInputElement) {
    this.file = input.files?.[0] ?? null;
    this.error.set('');
  }
  protected async submit(s: Statement, element: HTMLInputElement) {
    if ((!this.auth.portfolio() && !this.file) || !s.method || this.busy()) return;
    if (this.file && (this.file.size > 2097152 || !this.file.size)) {
      this.error.set('اختار صورة لا تتجاوز ٢ ميجابايت.');
      return;
    }
    this.busy.set(true);
    let proof = 'demo';
    try {
      if (!this.auth.portfolio()) {
        const reader = new FileReader();
        proof = await new Promise<string>((resolve, reject) => {
          reader.onload = () => resolve(String(reader.result).split(',')[1]);
          reader.onerror = () => reject();
          reader.readAsDataURL(this.file!);
        });
      }
    } catch {
      this.error.set('تعذّرت قراءة الصورة. اختار الملف تاني.');
      return;
    } finally {
      this.busy.set(false);
    }
    await this.send({
      path: 'driver/settlements',
      body: {
        attempt: crypto.randomUUID(),
        kind: this.type,
        amount: this.type === 'full' ? s.balance.debt : asPiasters(this.amount ?? 0),
        methodId: s.method.id,
        reference: this.reference.trim() || null,
        proof,
      },
      notice: 'اتسجّل طلب التسوية',
    });
    if (!this.file) element.value = '';
  }
  protected decide(id: number, approved: boolean) {
    const body = approved
      ? {
          approved,
          confirmed: this.confirmed,
          reason: this.reason,
          verifiedReference: this.verified.trim() || null,
        }
      : { approved, reason: this.reason };
    void this.send({
      path: 'admin/settlements/' + id + '/decision',
      body,
      notice: approved ? 'تم اعتماد التسوية' : 'تم رفض التسوية',
    });
  }
  protected adjust(e: Entry) {
    void this.send({
      path: 'admin/finance/' + this.recordId() + '/corrections',
      body: {
        attempt: crypto.randomUUID(),
        id: e.id,
        source: e.kind,
        amount: this.correction,
        reason: this.reason,
      },
      notice: 'تمت إضافة التصحيح',
    });
  }
}
