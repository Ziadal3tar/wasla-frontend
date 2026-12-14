import {Discipline} from './discipline';
import {Inbox} from './inbox';
import {DriverRating} from './feedback';
import { LiveFinance } from './live-finance';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { asPiasters, dateTime, money, number, piasters } from './demo';
import { DRIVER_ACTIONS, DriverOpportunity } from './driver.model';
import { LiveDriver } from './live-driver';
import { DriverNav } from './driver-nav';
import { DriverService } from './driver.service';
import { Order, completed, orderStatus, PAYMENT_LABELS, SERVICES, SERVICE_OPTIONS } from './order.model';
import { PlatformService } from './platform.service';
import { OrdersService } from './orders.service';

const PAGES = {
  home: ['لوحة السائق', 'اعرف إذا كنت جاهز لاستقبال طلب، وإيه الخطوة المطلوبة منك.'],
  available: ['الطلبات المتاحة', 'الطلبات المطابقة للقرية والخدمات والدفع والتزاماتك.'],
  offers: ['عروضي', 'راجع أسعار عروضك وصلاحيتها، واعرف نتيجة اختيار العميل.'],
  current: ['الطلب الجاري', 'نفّذ الخدمة وسجّل خطوة واحدة في كل مرة.'],
  bookings: ['الحجوزات القادمة', 'راجع المواعيد المؤكدة مع احتساب مدة الخدمة وهامش الانتقال.'],
  history: ['سجل الطلبات', 'راجع الطلبات المكتملة والملغية.'],
  finance: ['المالية', 'تابع العمولات والمديونية وطلبات التسوية.'],
  profile: ['ملف السائق', 'بياناتك التشغيلية وتقييمات العملاء وشارات الثقة.'],
  notifications: ['إشعارات السائق', 'تابع العروض المختارة وتحديثات العملاء.'],
  violations: ['المخالفات والاعتراضات', 'راجع المخالفة وقدّم اعتراضًا مرتبطًا بها.'],
} as const;
type Page = keyof typeof PAGES;

@Component({
  selector: 'wasla-driver-hub',
  imports: [Discipline, Inbox, DriverRating, LiveFinance, LiveDriver, RouterLink, FormsModule, DriverNav],
  templateUrl: './driver-hub.html',
})
export class DriverHub {
  protected readonly drivers = inject(DriverService);
  protected async returnHome() {
    if (await this.drivers.canOperate()) this.drivers.setTemporary();
  }
  protected readonly store = inject(OrdersService);
  protected readonly page = inject(ActivatedRoute).snapshot.data['page'] as Page;
  protected readonly title = PAGES[this.page];
  protected readonly services = SERVICES;
  protected readonly serviceKinds = SERVICE_OPTIONS;
  protected readonly status = orderStatus;
  protected readonly payment = PAYMENT_LABELS;
  protected readonly date = dateTime;
  protected readonly money = money;
  protected readonly piasters = piasters;
  protected readonly number = number;
  protected readonly platform = inject(PlatformService);
  protected readonly config = this.platform.policy;
  protected readonly upcoming = computed(() => this.store.driverAssignments()
    .filter(item => !item.cancelled && !completed(item) && !this.store.isCurrent(item))
    .sort((a, b) => Date.parse(a.request.scheduledAt) - Date.parse(b.request.scheduledAt)));
  protected readonly history = computed(() => this.store.driverAssignments().filter(item => item.cancelled || completed(item))
    .sort((a, b) => (b.commissionPostedAt ?? b.created) - (a.commissionPostedAt ?? a.created)));
  protected readonly current = computed(() => this.store.driverAssignments()
    .find(item => !item.cancelled && !completed(item) && this.store.isCurrent(item)));
  protected readonly count = computed(() => Object.fromEntries(this.serviceKinds.map(kind =>
    [kind, this.history().filter(item => item.request.kind === kind && completed(item)).length])));
  protected readonly rating = computed(() => {
    const ratings = this.history().flatMap(item => item.rating ? [item.rating] : []);
    return ratings.length ? { count: ratings.length, value: ratings.reduce((sum, value) => sum + value, 0) / ratings.length } : null;
  });
  protected readonly pending = computed(() => this.drivers.settlements().find(entry => entry.status === 'pending'));
  protected readonly ledger = computed(() => [
    ...this.store.driverMoney().entries.map(order => ({
      id: 'commission-' + order.id, time: order.commissionPostedAt!, amount: order.commissionPiasters!,
      label: 'عمولة ' + SERVICES[order.request.kind].label, order: order.id,
    })),
    ...this.drivers.corrections().map(entry => ({
      id: entry.id, time: entry.time, amount: entry.amount, label: 'تصحيح مالي · ' + entry.reason, order: undefined,
    })),
    ...this.drivers.settlements().flatMap(entry => entry.status === 'approved' ? [{
      id: entry.id, time: entry.reviewedAt!, amount: -entry.amount, label: 'تسوية معتمدة', order: undefined,
    }] : []),
  ].sort((a, b) => b.time - a.time));
  protected readonly feedback = signal('');
  protected settlementType: 'partial' | 'full' = 'partial';
  protected amount = 0;
  protected evidence = false;
  protected appealText = '';
  protected readonly offerOutcomes = {
    selected: 'العميل اختار عرضك', closed: 'أُغلق العرض', expired: 'انتهت الصلاحية', waiting: 'بانتظار اختيار العميل',
  };

  protected next(order: Order): string {
    if (order.adjustments?.some(item => item.decision === 'pending')) return 'استنّى قرار العميل على تعديل المشتريات.';
    return DRIVER_ACTIONS[order.request.kind][order.stage] ?? orderStatus(order).next;
  }

  protected offerText(item: DriverOpportunity): string {
    return item.outcome ? this.offerOutcomes[item.outcome] : '';
  }

  protected settle(): void {
    const debt = this.store.driverMoney().debt;
    const total = this.settlementType === 'full' ? debt : asPiasters(this.amount);
    if (this.drivers.requestSettlement(total, debt, this.settlementType, this.evidence)) {
      this.feedback.set('طلب التسوية اتسجّل. المديونية تفضل زي ما هي لحد الموافقة.');
      this.amount = 0;
      this.evidence = false;
    } else this.feedback.set('اختار مبلغًا أقل من الدين للتسوية الجزئية، أو اختار تسوية كاملة، وأرفق الإثبات التجريبي.');
  }

  protected appeal(id: string): void {
    if (this.drivers.appeal(id, this.appealText)) {
      this.appealText = '';
      this.feedback.set('الاعتراض اتسجّل وهو قيد المراجعة.');
    } else this.feedback.set('اكتب سبب الاعتراض.');
  }
}

