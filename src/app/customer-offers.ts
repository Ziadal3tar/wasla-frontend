import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Communication } from './communication';
import { BadgeList, type Badges } from './trust';
import { ratingLabel, type Rating } from './feedback';
import { Component, inject, input, output, signal } from '@angular/core';
import { AccountService, message } from './account.service';
import { dateTime, piasters } from './demo';
import { display, Stored } from './order-api';
import { Order } from './order.model';

type Choice = {
  id: string;
  driver: string;
  rating: Rating;
  badges: Badges;
  pricePiasters: number;
  eta: number;
  expiresAt: string;
  serverTime: string;
};
@Component({
  selector: 'wasla-customer-offers',
  imports: [BadgeList],
  templateUrl: './customer-offers.html',
})
export class CustomerOffers {
  readonly order = input.required<Order>();
  readonly updated = output<Order>();
  protected readonly auth = inject(AccountService);
  protected readonly choices = signal<Choice[]>([]);
  protected readonly selected = signal<Choice | null>(null);
  protected readonly feedback = signal('');
  protected readonly busy = signal(false);
  protected readonly date = dateTime;
  protected readonly money = piasters;
  protected readonly ratingLabel = ratingLabel;
  private revision = 0;
  private expiry?: ReturnType<typeof setTimeout>;
  private pendingSync = false;
  constructor() {
    inject(Communication)
      .orderChanges.pipe(takeUntilDestroyed())
      .subscribe((id) => {
        if (!id || this.order().id === id) this.sync();
      });
  }
  private sync() {
    if (this.busy()) this.pendingSync = true;
    else void this.refresh();
  }
  private finish(version: number) {
    if (version !== this.revision) return;
    this.busy.set(false);
    if (this.pendingSync) {
      this.pendingSync = false;
      void this.refresh();
    }
  }
  private timer?: ReturnType<typeof setInterval>;
  ngOnDestroy() {
    this.revision++;
    clearInterval(this.timer);
    clearTimeout(this.expiry);
  }
  protected async publish() {
    if (this.busy()) return;
    const version = ++this.revision;
    this.busy.set(true);
    try {
      const row = await this.auth.call<Stored>('orders/' + this.order().id + '/publish', {});
      if (version === this.revision) this.updated.emit(display(row));
    } catch (e) {
      if (version !== this.revision) return;
      this.feedback.set(message(e));
      try {
        await this.load(version, true);
      } catch {
        /* Manual refresh and replay remain available. */
      }
    } finally {
      this.finish(version);
    }
  }

  ngOnChanges() {
    clearInterval(this.timer);
    clearTimeout(this.expiry);
    const state = this.order().invitation?.state;
    if (state === 'waiting' || state === 'offered')
      this.timer = setInterval(() => {
        if (!this.busy() && !this.selected() && !document.hidden) void this.refresh();
      }, 15000);
    this.revision++;
    if (!this.order().confirmation) this.feedback.set('');
    this.busy.set(false);
    this.selected.set(null);
    this.choices.set([]);
    if (!this.order().confirmation) void this.refresh(false);
  }
  protected async refresh(reconcile = true) {
    const version = ++this.revision;
    this.busy.set(true);
    this.feedback.set('');
    try {
      await this.load(version, reconcile);
    } catch (e) {
      if (version === this.revision) {
        this.choices.set([]);
        this.selected.set(null);
        this.feedback.set(message(e));
      }
    } finally {
      this.finish(version);
    }
  }
  private async load(version: number, reconcile: boolean, attempted?: string) {
    const path = 'orders/' + this.order().id;
    const started = performance.now();
    const quotes = await this.auth.call<Choice[]>(path + '/offers');
    if (version !== this.revision) return;
    clearTimeout(this.expiry);
    const choice = this.selected();
    if (choice)
      this.selected.set(
        quotes.find(
          (q) => q.id === choice.id && q.pricePiasters === choice.pricePiasters && q.eta === choice.eta,
        ) ?? null,
      );
    this.choices.set(quotes);
    if (quotes.length) {
      const remaining = Math.min(...quotes.map((q) => Date.parse(q.expiresAt) - Date.parse(q.serverTime)));
      this.expiry = setTimeout(
        () => {
          const active = quotes.filter(
            (q) => Date.parse(q.expiresAt) - Date.parse(q.serverTime) > performance.now() - started,
          );
          this.choices.set(active);
          if (!active.some((q) => q.id === this.selected()?.id)) this.selected.set(null);
          this.sync();
        },
        Math.min(2147483647, Math.max(50, remaining - (performance.now() - started))),
      );
    }
    if (reconcile) {
      const row = await this.auth.call<Stored>(path);
      if (
        version === this.revision &&
        !row.confirmation &&
        (row.cancelledBeforeAssignmentAt || row.invitation?.state !== this.order().invitation?.state)
      ) {
        this.updated.emit(display(row));
      }
      if (version === this.revision && row.confirmation) {
        this.feedback.set(
          attempted && attempted !== row.confirmation.offerId
            ? 'الطلب اتأكد بالفعل بعرض مختلف. دي بيانات الاختيار المحفوظ.'
            : '',
        );
        this.updated.emit(display(row));
      }
    }
  }
  protected async confirm() {
    const choice = this.selected();
    if (!choice || this.busy()) return;
    const version = ++this.revision;
    this.busy.set(true);
    this.feedback.set('');
    try {
      const row = await this.auth.call<Stored>('orders/' + this.order().id + '/confirm', {
        offerId: choice.id,
        pricePiasters: choice.pricePiasters,
      });
      if (version === this.revision) this.updated.emit(display(row));
    } catch (e) {
      if (version !== this.revision) return;
      this.feedback.set(message(e));
      this.selected.set(null);
      this.choices.set([]);
      try {
        await this.load(version, true, choice.id);
      } catch {
        if (version === this.revision)
          this.feedback.set('تعذّر التأكد من حالة الطلب. حدّث العروض قبل المحاولة تاني.');
      }
    } finally {
      this.finish(version);
    }
  }
}
