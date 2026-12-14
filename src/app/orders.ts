import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Communication } from './communication';
import { CancelPending } from './cancel-pending';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LucideArrowLeft, LucideClipboardList, LucideDynamicIcon, LucidePlus } from '@lucide/angular';
import { dateTime, money, number } from './demo';
import {
  addressText,
  completed,
  orderStatus,
  SERVICES,
  SERVICE_OPTIONS,
  upcoming,
  validOffer,
} from './order.model';
import { AccountService } from './account.service';
import { listOrders } from './order-api';
import type { Order } from './order.model';
import type { Records } from './order-api';
import { OrdersService } from './orders.service';

const FILTERS = [
  { value: 'active', label: 'النشطة' },
  { value: 'upcoming', label: 'القادمة' },
  { value: 'past', label: 'السابقة' },
] as const;
type Filter = (typeof FILTERS)[number]['value'];

@Component({
  selector: 'wasla-orders',
  imports: [CancelPending, RouterLink, LucideDynamicIcon],
  templateUrl: './orders.html',
})
export class OrdersPage {
  protected readonly store = inject(OrdersService);
  protected readonly records = inject(ActivatedRoute).snapshot.data['records'] as Records | null;
  private readonly current = signal(this.records?.rows);
  private readonly rows = computed(() => this.current() ?? this.store.orders());
  private revision = 0;
  private auth=inject(AccountService);
  protected more=signal(this.records?.rows.length===50);
  protected loading=signal(false);
  protected failed=signal(false);
  protected async older(){
    if(this.loading())return;
    this.loading.set(true);this.failed.set(false);
    const v=this.revision;
    try{
      const rows=await listOrders(this.auth,'',this.rows().at(-1)?.id);
      if(v===this.revision){this.current.set([...this.rows(),...rows]);this.more.set(rows.length===50)}
    }catch{this.failed.set(true)}finally{this.loading.set(false)}
  }
  constructor() {
    const auth = inject(AccountService);
    inject(Communication)
      .orderChanges.pipe(takeUntilDestroyed())
      .subscribe(async (id) => {
        if (!this.records || (id && !this.rows().some((o) => o.id === id))) return;
        const v = ++this.revision;
        try {
          const rows = await listOrders(auth);
          if (v === this.revision){
            this.current.set(rows);this.more.set(rows.length===50);
          }
        } catch {
          /* Keep the last list while disconnected. */
        }
      });
  }
  protected update(row: Order) {
    this.revision++;
    this.current.update((rows) => rows?.map((o) => (o.id === row.id ? row : o)));
    if (row.cancelled) this.filter.set('past');
  }
  private readonly createdId = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('created'));
  protected readonly created = this.rows().find((order) => order.id === this.createdId);
  protected readonly services = SERVICES;
  protected readonly options = SERVICE_OPTIONS;
  protected readonly filters = FILTERS;
  protected readonly filter = signal<Filter>(this.created && upcoming(this.created) ? 'upcoming' : 'active');
  protected readonly kind = signal('all');
  protected readonly status = orderStatus;
  protected readonly isValid = validOffer;
  protected readonly isUpcoming = upcoming;
  protected readonly address = addressText;
  protected readonly date = dateTime;
  protected readonly currency = money;
  protected readonly number = number;
  protected readonly arrow = LucideArrowLeft;
  protected readonly clipboard = LucideClipboardList;
  protected readonly plus = LucidePlus;
  protected readonly filtered = computed(() => {
    const filter = this.filter();
    const kind = this.kind();
    const now = this.store.now();
    return this.rows().filter((order) => {
      const past = order.cancelled || completed(order);
      const later = upcoming(order, now);
      return (
        (kind === 'all' || order.request.kind === kind) &&
        (filter === 'past' ? past : !past && (filter === 'upcoming' ? later : !later))
      );
    });
  });
}
