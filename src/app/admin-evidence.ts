import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccountService, message } from './account.service';
import { dateTime, piasters } from './demo';
type Entry = {
  actor: string;
  at: string;
  action: string;
  target: string;
  reason: string | null;
  result: string | null;
};
@Component({
  selector: 'wasla-admin-audit',
  imports: [FormsModule],
  styles: ['article div{min-width:0;overflow-wrap:anywhere}'],
  template: ` <header class="admin-heading">
      <h1 tabindex="-1">سجل الإدارة</h1>
      <p>تظهر العمليات حسب صلاحياتك. الفترات بتوقيت مصر.</p>
    </header>
    <form class="panel admin-filter" (ngSubmit)="load(0)">
      <label class="field"
        >بحث بالمسؤول أو العملية أو السجل أو السبب<input
          type="search"
          name="term"
          [(ngModel)]="term"
          maxlength="100"
      /></label>
      <label class="field"
        >الفترة<select name="period" [(ngModel)]="period">
          <option value="all">كل الفترات</option>
          <option value="today">اليوم</option>
          <option value="week">آخر ٧ أيام</option>
        </select></label
      >
      <button class="button primary" [disabled]="busy()">بحث</button>
    </form>
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    } @else if (busy()) {
      <p role="status">جاري التحميل…</p>
    } @else {
      <div class="admin-table">
        <div class="admin-row admin-table-head">
          <strong>العملية</strong><strong>التوقيت</strong><strong>السجل</strong><strong>السبب</strong
          ><strong>النتيجة</strong>
        </div>
        @for (row of rows(); track $index) {
          <article class="admin-row">
            <div>
              <h2>{{ row.action }}</h2>
              <p>{{ row.actor }}</p>
            </div>
            <div>{{ date(row.at) }}</div>
            <div>
              <bdi>{{ row.target }}</bdi>
            </div>
            <div>{{ row.reason || '—' }}</div>
            <div>{{ row.result || '—' }}</div>
          </article>
        } @empty {
          <p class="panel muted">مفيش عمليات إدارية تطابق البحث.</p>
        }
      </div>
      <div class="action-row">
        <button class="button secondary" [disabled]="!offset" (click)="load(offset - 20)">السابق</button>
        <button class="button secondary" [disabled]="!more()" (click)="load(offset + 20)">التالي</button>
      </div>
    }`,
})
export class AdminAudit {
  private auth = inject(AccountService);
  protected term = '';
  protected period = 'all';
  protected offset = 0;
  protected date = dateTime;
  protected error = signal('');
  protected busy = signal(false);
  protected more = signal(false);
  protected rows = signal<Entry[]>([]);
  private search = '';
  constructor() {
    void this.load(0);
  }
  protected async load(offset: number) {
    if (this.busy()) return;
    this.error.set('');
    this.busy.set(true);
    if (!offset) this.search = new URLSearchParams({ period: this.period, q: this.term }).toString();
    try {
      const result = await this.auth.call<{ rows: Entry[]; more: boolean }>(
        'admin/audit?' + this.search + '&offset=' + offset,
      );
      this.rows.set(result.rows);
      this.more.set(result.more);
      this.offset = offset;
    } catch (e) {
      this.rows.set([]);
      this.error.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
}
const states = {
  selected: 'مختار',
  closed: 'مغلق',
  active: 'مفتوح',
  expired: 'منتهي',
  replaced: 'تم استبداله',
};
type Quote = { name: string; price: number; issued: string; eta: number; state: keyof typeof states };
type Vote = { score: number; targetRole: 'customer' | 'driver' };
@Component({
  selector: 'wasla-order-review',
  template: ` <button type="button" class="button secondary" [disabled]="busy()" (click)="load()">
      مراجعة العروض والتقييمات
    </button>
    @if (error()) {
      <p role="alert">{{ error() }}</p>
    }
    @if (history(); as h) {
      <h3>العروض وقت تقديمها</h3>
      @for (q of h.offers; track $index) {
        <p>
          {{ q.name }} · {{ money(q.price) }} · {{ q.eta }} دقيقة · {{ states[q.state] }} ·
          {{ date(q.issued) }}
        </p>
      } @empty {
        <p>لم يتلقّ الطلب عروضًا.</p>
      }
      <h3>تقييمات هذا الطلب</h3>
      @for (v of h.ratings; track v.targetRole) {
        <p>{{ v.targetRole === 'driver' ? 'تقييم السائق' : 'تقييم العميل' }} · {{ v.score }} من ٥</p>
      } @empty {
        <p>لا توجد تقييمات.</p>
      }
    }`,
})
export class OrderReview {
  readonly id = input.required<number>();
  private auth = inject(AccountService);
  protected money = piasters;
  protected date = dateTime;
  protected states = states;
  protected busy = signal(false);
  protected error = signal('');
  protected history = signal<{ offers: Quote[]; ratings: Vote[] } | null>(null);
  ngOnChanges() {
    this.history.set(null);
    this.error.set('');
  }
  protected async load() {
    const id = this.id(),
      prefix = 'admin/orders/' + id;
    this.busy.set(true);
    this.error.set('');
    this.history.set(null);
    try {
      const [offers, ratings] = await Promise.all([
        this.auth.call<Quote[]>(prefix + '/offers'),
        this.auth.call<Vote[]>(prefix + '/ratings'),
      ]);
      if (id === this.id()) this.history.set({ offers, ratings });
    } catch (e) {
      if (id === this.id()) this.error.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
}
