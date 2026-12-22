import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Communication } from './communication';
import { ExecutionPanel } from './execution-panel';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccountService, message } from './account.service';
import { DriverService } from './driver.service';
import { display, Stored } from './order-api';
import { Order, PHASES, ServiceKind, SERVICES, PAYMENT_LABELS } from './order.model';
import { RequestSummary } from './request-summary';
import { dateTime, piasters, asPiasters } from './demo';

type Job = {
  replyUntil?: string;
  orderId: number;
  kind: ServiceKind;
  origin: string;
  destination: string;
  payment: 'cash' | 'wallet';
  scheduledAt: string | null;
  pricePiasters: number;
  passengers?: number;
  luggage?: boolean;
  payer?: string;
  funding?: string;
  budgetPiasters?: number;
  items?: number;
  units?: number;
};
type Quote = Job & {
  id: string;
  status: 'active' | 'selected' | 'expired' | 'closed';
  expiresAt: string;
  orderStatus?: string;
  due?: boolean;
  phase?: keyof typeof PHASES;
  eta: number;
};
type Market = {
  debt: number;
  limit: number;
  blocked: boolean;
  penaltyBlocked: boolean;
  temporary: { until: string; orderId: number | null } | null;
  available: boolean;
  village: string | null;
  cancelledInvitations: number[];
  jobs: Job[];
  offers: Quote[];
};

@Component({
  selector: 'wasla-live-driver',
  imports: [ExecutionPanel, RouterLink, FormsModule, RequestSummary],
  templateUrl: './live-driver.html',
})
export class LiveDriver {
  readonly page = input.required<string>();
  readonly orderId = input<number>();
  protected readonly auth = inject(AccountService);
  private readonly drivers = inject(DriverService);
  protected readonly market = signal<Market | null>(null);
  protected readonly assigned = signal<Order | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly services = SERVICES;
  protected readonly payment = PAYMENT_LABELS;
  protected readonly money = piasters;
  protected readonly date = dateTime;
  protected readonly phases = PHASES;
  protected readonly labels = {
    active: 'بانتظار اختيار العميل',
    expired: 'انتهت الصلاحية',
    selected: 'اختارك العميل',
    closed: 'اختار العميل سائق تاني',
  };
  protected readonly previous = computed(() =>
    this.market()?.offers.find((q) => q.orderId === this.orderId()),
  );
  protected readonly job = computed(() => this.market()?.jobs.find((q) => q.orderId === this.orderId()));
  protected readonly list = computed<Job[]>(() => {
    const m = this.market();
    if (!m) return [];
    switch (this.page()) {
      case 'detail':
        return [this.job() ?? this.previous()].filter((j): j is Job => !!j);
      case 'available':
        return m.jobs;
      case 'history':
        return m.offers.filter((q) => q.status === 'selected' && q.orderStatus !== 'assigned');
      case 'offers':
        return m.offers;
      default:
        return m.offers
          .filter(
            (q) =>
              q.status === 'selected' &&
              q.orderStatus === 'assigned' &&
              (this.page() === 'home' || (this.page() === 'bookings') === !q.due),
          )
          .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''));
    }
  });
  protected quote(job: Job) {
    return this.market()?.offers.find((q) => q.orderId === job.orderId);
  }
  protected mode = 'proposed';
  protected price = 0;
  protected eta = 10;
  protected sent = signal(false);
  private version = 0;
  private pendingSync = false;
  constructor() {
    inject(Communication)
      .orderChanges.pipe(takeUntilDestroyed())
      .subscribe((id) => {
        if (id && this.orderId() && id !== this.orderId()) return;
        if (this.busy()) this.pendingSync = true;
        else void this.update();
      });
  }
  ngOnChanges() {
    this.sent.set(false);
    this.market.set(null);
    this.assigned.set(null);
    void this.update();
  }
  protected async update(action?: () => Promise<void>) {
    const version = ++this.version;
    this.busy.set(true);
    this.error.set('');
    try {
      try {
        await action?.();
      } catch (e) {
        if (version === this.version) this.error.set(message(e));
      }
      const market = await this.auth.call<Market>('driver/market');
      if (version !== this.version) return;
      const keepDraft =
        this.job()?.orderId === this.orderId() &&
        !!this.job() &&
        this.previous()?.id === market.offers.find((o) => o.orderId === this.orderId())?.id;
      this.market.set(market);
      const q = this.previous();
      if (q?.status === 'selected') {
        const row = await this.auth.call<Stored>('driver/orders/' + q.orderId);
        if (version === this.version) this.assigned.set(display(row));
      } else if (this.job() && !keepDraft) {
        this.price = (q?.pricePiasters ?? this.job()!.pricePiasters) / 100;
        this.eta = q?.eta ?? 10;
        this.mode = q && q.pricePiasters !== this.job()!.pricePiasters ? 'alternative' : 'proposed';
      }
    } catch (e) {
      if (version === this.version) {
        this.market.set(null);
        this.assigned.set(null);
        this.error.set(message(e));
        await this.auth.checkDriver();
      }
    } finally {
      if (version === this.version) {
        this.busy.set(false);
        if (this.pendingSync) {
          this.pendingSync = false;
          void this.update();
        }
      }
    }
  }
  protected home() {
    void this.update(async () => {
      await this.auth.call('driver/return-home', {});
    });
  }
  protected changed(order: Order) {
    const finished = !this.assigned()?.execution?.releasedAt && order.execution?.releasedAt;
    this.assigned.set(order);
    if (finished) void this.update();
  }
  protected toggle(available: boolean) {
    void this.update(() => this.drivers.toggleAvailable(available));
  }
  protected decline(job: Job) {
    void this.update(async () => {
      await this.auth.call('driver/orders/' + job.orderId + '/decline', {scope:job.replyUntil?'exclusive':'public'});
    });
  }
  protected submit(job: Job) {
    if (this.busy()) return;
    const data = {
      scope: job.replyUntil ? 'exclusive' : 'public',
      eta: this.eta,
      pricePiasters: this.mode === 'proposed' ? job.pricePiasters : asPiasters(this.price),
      replaceId: this.previous()?.id,
    };
    void this.update(async () => {
      await this.auth.call('driver/orders/' + job.orderId + '/offers', data);
      this.sent.set(true);
    });
  }
}
