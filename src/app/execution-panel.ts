import {RouterLink} from '@angular/router';
import {OrderThread} from './order-thread';
import {FeedbackPanel} from './feedback';
import { Component, HostListener, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { AccountService, message } from './account.service';
import { Order, Product, PHASES } from './order.model';
import { Stored, display } from './order-api';
import { asPiasters, dateTime, piasters } from './demo';

@Component({ selector: 'wasla-execution', imports: [RouterLink, OrderThread, FeedbackPanel, FormsModule], templateUrl: './execution-panel.html' })
export class ExecutionPanel {
  readonly order = input.required<Order>();
  readonly roleName = input.required<'customer' | 'driver' | 'admin'>();
  readonly updated = output<Order>();
  protected readonly auth = inject(AccountService);
  protected readonly date = dateTime;
  protected readonly money = piasters;
  protected readonly phases = PHASES;
  protected readonly actors = { driver: 'السائق', customer: 'العميل', admin: 'الإدارة' };
  protected readonly decisions = {
    pending: 'بانتظار العميل',
    approved: 'موافق عليه',
    rejected: 'مرفوض',
    withdrawn: 'مسحوب',
  };
  protected readonly labels: Record<string, string> = {
    arrive: 'أعلن الوصول',
    start: 'بدأ المشوار',
    pickup: 'استلم الطرد من المرسل',
    propose: 'اقترح تعديلًا',
    withdraw: 'سحب التعديل',
    approve: 'وافق على التعديل',
    reject: 'رفض التعديل',
    purchase: 'سجّل الشراء',
    complete: 'أعلن الإتمام',
    cancel: 'طلب الإلغاء',
    cancelLate: 'ألغى للتأخير دون عقوبة',
    failed: 'أبلغ بتعذّر التسليم',
    resume: 'سمح باستئناف التسليم',
    handover: 'وثّق انتقال العهدة',
    disputeArrival: 'اعترض على الوصول',
    disputeCompletion: 'اعترض على الإتمام',
    resolve: 'سجّل نتيجة المراجعة',
  };
  protected readonly busy = signal(false);
  protected readonly feedback = signal('');
  protected readonly retry = signal<object | null>(null);
  protected reason = '';
  protected holder = '';
  protected reference = '';
  protected lines: Product[] = [];
  protected limit = 0;
  protected cost: number | null = null;
  private id = 0;
  private version = -1;
  ngOnChanges() {
    const row = this.order(),
      s = row.execution!;
    if (row.id === this.id && s.version === this.version) return;
    if (row.id !== this.id) this.feedback.set('');
    this.id = row.id;
    this.version = s.version;
    this.retry.set(null);
    this.reason = this.holder = this.reference = '';
    this.cost = null;
    this.lines = structuredClone(s.proposal?.lines ?? row.request.products);
    this.limit = (s.proposal?.limitPiasters ?? row.request.budget * 100) / 100;
  }
  protected describe(lines: Product[]) {
    return lines.map((l) => l.name + ' × ' + l.quantity).join('، ');
  }
  @HostListener('window:focus')
  @HostListener('window:pageshow')
  protected async refresh() {
    if (this.busy() || this.retry() || !this.id) return;
    this.busy.set(true);
    const id = this.id;
    try {
      const path = this.roleName() === 'driver' ? 'driver/orders/' : 'orders/';
      const row = await this.auth.call<Stored>(path + id);
      if (id === this.id) this.updated.emit(display(row));
    } catch (e) {
      this.feedback.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
  protected act(action: string, fields: object = {}) {
    void this.send({ version: this.version, action, ...fields });
  }
  protected propose() {
    this.act('propose', { lines: structuredClone(this.lines), limitPiasters: asPiasters(this.limit) });
  }
  protected buy() {
    const p = this.order().execution!.proposal;
    this.act('purchase', {
      proposalVersion: p?.decision === 'approved' ? p.version : null,
      costPiasters: asPiasters(this.cost ?? 0),
    });
  }
  protected async send(data: object) {
    if (this.busy()) return;
    this.busy.set(true);
    this.feedback.set('');
    this.retry.set(null);
    const id = this.id;
    let reload = false;
    try {
      const row = await this.auth.call<Stored>('orders/' + id + '/actions', data);
      if (id === this.id) this.updated.emit(display(row));
    } catch (e) {
      if (id !== this.id) return;
      if (!(e instanceof HttpErrorResponse) || e.status === 0 || e.status >= 500) {
        this.retry.set(data);
        this.feedback.set('ما وصلناش تأكيد الحفظ. أعد نفس المحاولة بأمان.');
      } else {
        this.feedback.set(message(e));
        reload = e.status === 409;
      }
    } finally {
      this.busy.set(false);
    }
    if (reload) await this.refresh();
  }
}
