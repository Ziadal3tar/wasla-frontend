import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AccountService, message } from './account.service';
import { AdminFrame } from './admin-frame';
import { number, piasters } from './demo';
import { SERVICES, SERVICE_OPTIONS, ServiceKind } from './order.model';

const cards: Record<string, [string, string, string?]> = {
  urgent: ['tickets', 'بلاغات عاجلة', 'راجع الواقعة أو الاعتراض أولًا'],
  joining: ['accounts', 'انضمام السائقين', 'افحص طلب القيادة'],
  verification: ['accounts', 'مراجعة المستندات', 'راجع نسخ الهوية والرخص المعلّقة'],
  changes: ['accounts', 'تعديل بيانات القيادة', 'راجع التغيير قبل اعتماده'],
  pending: ['settlements', 'التسويات المعلقة', 'تحقق من وصول المبلغ'],
  open: ['tickets', 'شكاوى عادية', 'بانتظار قرار الإدارة'],
  appealed: ['tickets', 'اعتراضات الشكاوى', 'راجع القرار محل الاعتراض'],
  appeals: ['appeals', 'اعتراضات المخالفات', 'احسم الاعتراض'],
  waiting: ['tickets', 'بانتظار رد المستخدم'],
  customers: ['accounts', 'حسابات العملاء'],
  approved: ['accounts', 'سائقون معتمدون'],
  available: ['accounts', 'متاح الآن'],
  active: ['orders', 'نشطة'],
  completed: ['orders', 'مكتملة'],
  cancelled: ['orders', 'ملغاة'],
  upcoming: ['orders', 'حجوزات مؤكدة قادمة'],
  commissions: ['finance', 'العمولات المسجلة'],
  paid: ['finance', 'المسدّد المعتمد'],
  debt: ['finance', 'صافي المديونية الحالية'],
};
export const boardTitle = (key: string, mode: string) => (cards[key]?.[0] === mode ? cards[key][1] : '');
type Summary = { metrics: Record<string, number>; villages: { id: string; name: string }[] };
@Component({
  selector: 'wasla-dashboard',
  imports: [FormsModule, RouterLink],
  templateUrl: './dashboard.html',
  styles: [
    `
      :host {
        display: grid;
        gap: 1.1rem;
      }
      h2 {
        margin: 0 0 0.4rem;
      }
      p {
        margin: 0.25rem 0;
      }
      .tasks {
        display: grid;
        gap: 0.6rem;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
      }
      .tasks a {
        display: grid;
        grid-template-columns: auto 1fr;
        align-items: center;
        column-gap: 0.7rem;
        padding: 0.75rem;
        border: 1px solid var(--line);
        border-radius: 1rem;
        color: var(--ink);
        text-decoration: none;
      }
      .tasks strong {
        grid-row: span 2;
        font-size: 1.6rem;
        color: var(--primary);
      }
      .clear-tasks {
        display: flex;
        flex-wrap: wrap;
        gap: 0.35rem 0.9rem;
        margin-block: 0.6rem;
      }
      .clear-tasks a {
        font-size: 0.91rem;
        color: var(--muted);
        text-underline-offset: 0.2rem;
      }
      .tasks small {
        color: var(--muted);
      }
      .tasks .urgent {
        background: #fff1e9;
        border-color: #c84925;
      }
      .urgent strong {
        color: #a43216;
      }
      .tasks a:hover {
        border-color: var(--primary);
      }
      .admin-metric strong {
        font-size: 1.35rem;
        overflow-wrap: anywhere;
      }
      .admin-filter {
        display: flex;
        flex-wrap: wrap;
        gap: 0.8rem;
      }
      .field {
        flex: 1 1 11rem;
        min-width: 0;
      }
    `,
  ],
})
export class Dashboard {
  private auth = inject(AccountService);
  data = signal<Summary | null>(null);
  error = signal('');
  period = 'all';
  village = '';
  kind = '';
  kinds = SERVICE_OPTIONS;
  services = SERVICES;
  cards = cards;
  num = number;
  money = piasters;
  tasks = Object.keys(cards).filter((k) => cards[k][2]);
  groups = [
    {
      label: 'الحسابات الآن',
      keys: ['customers', 'approved', 'available', 'joining'],
      note: 'كل سائق له حساب عميل يُحسب مرة واحدة ضمن العملاء. «متاح الآن» يعني تشغيل التوفر، وقد تمنع المديونية أو الالتزامات استقبال طلب.',
    },
    {
      label: 'الطلبات حسب تاريخ الإنشاء',
      keys: ['active', 'completed', 'cancelled', 'upcoming'],
      note: 'النشطة تشمل انتظار العروض والمخصّصة، ومنها الحجوزات المؤكدة القادمة. يُحسب الطلب مرة واحدة في قرية الانطلاق أو الاستلام أو بدء الشراء.',
    },
    {
      label: 'المالية · كل القرى والخدمات',
      keys: ['commissions', 'paid', 'debt'],
      note: 'العمولة والسداد حسب تاريخ القيد. المديونية تشمل التصحيحات وكل الفترات.',
    },
  ];
  constructor() {
    void this.load();
  }
  async load() {
    this.data.set(null);
    this.error.set('');
    try {
      this.data.set(
        await this.auth.call<Summary>('admin/dashboard?' + new URLSearchParams(this.params('active'))),
      );
    } catch (e) {
      this.error.set(message(e));
    }
  }
  params(k: string) {
    const q: Record<string, string> = {};
    if (cards[k][0] === 'orders') {
      if (this.kind) q['kind'] = this.kind;
      if (this.village) q['village'] = this.village;
      q['period'] = this.period;
    } else if (k === 'paid' || k === 'commissions') q['period'] = this.period;
    return q;
  }
  link(k: string) {
    if(k==='verification')return ['/admin','identity'];
    return ['/admin', cards[k][0], 'results', k];
  }
  hasTask(m: Record<string, number>) {
    return this.tasks.some((k) => m[k] > 0);
  }
  allowed(m: Record<string, number>) {
    return this.tasks.some((k) => k in m);
  }
}

type Row = {
  id: string | number;
  amount?: number;
  kind?: ServiceKind;
  orderId?: number;
  driverId?: string;
  name?: string;
  urgent?: boolean;
};
@Component({
  selector: 'wasla-board-list',
  imports: [AdminFrame, RouterLink],
  template: ` <wasla-admin-frame>
    <section class="flow-stack">
      <header class="admin-heading">
        <a class="text-link" routerLink="/admin">نظرة عامة</a>
        <h1 tabindex="-1">{{ title }}</h1>
        <a class="text-link" [routerLink]="['/admin', mode]">عرض القائمة الكاملة</a>
      </header>
      @if (error()) {
        <p role="alert">{{ error() }}</p>
        <button class="button" (click)="load(page)">حاول مرة أخرى</button>
      } @else if (data(); as d) {
        <strong data-total>{{ d.total }} نتيجة · صفحة {{ page }}</strong>
        @if (d.amount !== undefined) {
          <p>إجمالي النتائج {{ money(d.amount) }}</p>
        }
        @for (r of d.rows; track r.id) {
          <a class="panel compact-row text-link" [routerLink]="['/admin', mode, r.driverId || r.id]">
            <b
              >{{ r.urgent ? 'عاجل · ' : '' }}{{ r.kind ? services[r.kind].label : label }}
              @if (key !== 'debt') {
                <bdi>#{{ r.id }}</bdi>
              }
            </b>
            @if (r.name) {
              <span>{{ r.name }}</span>
            }
            @if (r.orderId) {
              <span>طلب #{{ r.orderId }}</span>
            }
            @if (r.amount !== undefined) {
              <span>{{ money(r.amount) }}</span>
            }
            <span>{{ mode === 'finance' ? 'كشف السائق' : 'فتح السجل' }} ←</span>
          </a>
        } @empty {
          <p>لا توجد نتائج لهذا الاختيار.</p>
        }
        <div class="action-row">
          <button class="button secondary" [disabled]="page === 1" (click)="load(page - 1)">السابق</button>
          <button class="button secondary" [disabled]="page * 10 >= d.total" (click)="load(page + 1)">
            التالي
          </button>
        </div>
      } @else {
        <p role="status">جارٍ تحميل النتائج…</p>
      }
    </section>
  </wasla-admin-frame>`,
})
export class BoardList {
  route = inject(ActivatedRoute).snapshot;
  mode = this.route.data['mode'];
  key = this.route.paramMap.get('board')!;
  title = boardTitle(this.key, this.mode);
  label =
    this.key === 'paid' || this.key === 'pending'
      ? 'تسوية'
      : this.key === 'commissions'
        ? 'عمولة طلب'
        : this.key === 'debt'
          ? 'مديونية'
          : this.mode === 'tickets'
            ? 'بلاغ'
            : 'مخالفة';
  auth = inject(AccountService);
  page = 1;
  error = signal('');
  data = signal<{ total: number; amount?: number; rows: Row[] } | null>(null);
  services = SERVICES;
  money = piasters;
  constructor() {
    void this.load(1);
  }
  async load(n: number) {
    this.page = n;
    this.data.set(null);
    this.error.set('');
    if (cards[this.key]?.[0] !== this.mode) {
      this.error.set('الفلتر غير صحيح');
      return;
    }
    const query = new URLSearchParams({ ...this.route.queryParams, board: this.key, page: String(n) });
    try {
      this.data.set(
        await this.auth.call<{ total: number; amount?: number; rows: Row[] }>(
          'admin/dashboard/list?' + query,
        ),
      );
    } catch (e) {
      this.error.set(message(e));
    }
  }
}
