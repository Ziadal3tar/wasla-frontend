import { BadgeList, type Badges } from './trust';
import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccountService, message } from './account.service';
import { SERVICES, SERVICE_OPTIONS } from './order.model';

export type Rating = number | 'limited' | null;
export type Favorite = { driverId: string; name: string; rating: Rating };
export const ratingLabel = (value: Rating) =>
  value === null
    ? 'جديد'
    : value === 'limited'
      ? 'التقييم محجوب لقلة المشاركين'
      : value.toLocaleString('ar-EG') + ' من ٥';

type Own = { score: number | null; saved: boolean };
@Component({
  selector: 'wasla-feedback',
  imports: [FormsModule, RouterLink],
  template: ` <section class="panel flow-stack detail-feedback" aria-label="تقييم الخدمة">
    <h2>{{ customer() ? 'تقييم السائق' : 'تقييم العميل' }}</h2>
    @if (state(); as own) {
      @if (own.score) {
        <p class="feedback">تقييمك {{ own.score }} من ٥</p>
      } @else {
        <p class="muted">التقييم اختياري ومرة واحدة. لا يظهر اسمك، لكن ممكن الطرف الآخر يخمّن مين قيّمه.</p>
        <form class="action-row" (ngSubmit)="send('rating', { score })">
          <label class="field"
            >تقييمك<select name="score" [(ngModel)]="score">
              <option [ngValue]="null">اختار درجة</option>
              @for (n of [5, 4, 3, 2, 1]; track n) {
                <option [ngValue]="n">{{ n }} من ٥</option>
              }
            </select></label
          >
          <button class="button secondary" [disabled]="!score || busy()">احفظ التقييم</button>
        </form>
      }
      @if (customer()) {
        <div class="action-row">
          <button
            type="button"
            class="button secondary"
            [disabled]="busy()"
            (click)="send('favorite', { saved: !own.saved })"
          >
            {{ own.saved ? 'إزالة من المفضلة' : 'أضف السائق للمفضلة' }}
          </button>
          @if (own.saved) {
            <a routerLink="/favorites" class="text-link">محفوظ في المفضلة</a>
          }
        </div>
      }
    }
    @if (busy()) {
      <p role="status">جاري التحديث…</p>
    }
    @if (error()) {
      <p role="alert" class="field-error">{{ error() }}</p>
      <button class="button secondary" (click)="send()">تحديث التقييم</button>
    }
  </section>`,
})
export class FeedbackPanel {
  readonly orderId = input.required<number>();
  readonly customer = input.required<boolean>();
  private auth = inject(AccountService);
  protected state = signal<Own | null>(null);
  protected busy = signal(false);
  protected error = signal('');
  protected score: number | null = null;
  ngOnChanges() {
    this.score = null;
    this.state.set(null);
    void this.send();
  }
  protected async send(path = 'feedback', body?: object) {
    const id = this.orderId();
    this.busy.set(true);
    this.error.set('');
    try {
      const state = await this.auth.call<Own>('orders/' + id + '/' + path, body);
      if (id === this.orderId()) this.state.set(state);
    } catch (e) {
      if (id === this.orderId()) this.error.set(message(e));
    } finally {
      if (id === this.orderId()) this.busy.set(false);
    }
  }
}

@Component({
  selector: 'wasla-favorites',
  imports: [RouterLink],
  template: ` <section class="flow-stack narrow-flow" aria-label="السائقون المفضلون">
    <p class="muted">
      حفظ السائق مش ضمان لتوفره. بنراجع القرية والخدمة والميعاد عند مراجعة الطلب وقبل إرساله.
    </p>
    @if (list(); as drivers) {
      @for (d of drivers; track d.driverId) {
        <article class="panel flow-stack">
          <div class="compact-row">
            <div>
              <h2>{{ d.name }}</h2>
              <p>محفوظ في المفضلة · {{ label(d.rating) }}</p>
            </div>
            <button type="button" class="button secondary" [disabled]="busy()" (click)="load(d.driverId)">
              إزالة من المفضلة
            </button>
          </div>
          <div class="action-row favorite-choices">
            @for (kind of kinds; track kind) {
              <a class="text-link" [routerLink]="['/request', kind]" [queryParams]="{ driver: d.driverId }"
                >اطلب {{ services[kind].label }}</a
              >
            }
          </div>
        </article>
      } @empty {
        <p class="panel">
          تقدر تضيف سائق من تفاصيل طلب مكتمل في <a class="text-link" routerLink="/orders">طلباتي</a>.
        </p>
      }
    }
    @if (busy()) {
      <p role="status">جاري التحديث…</p>
    }
    @if (error()) {
      <p role="alert" class="field-error">{{ error() }}</p>
      <button class="button secondary" (click)="load()">تحديث المفضلة</button>
    }
  </section>`,
})
export class Favorites {
  protected list = signal<Favorite[] | null>(null);
  protected kinds = SERVICE_OPTIONS;
  protected services = SERVICES;
  protected label = ratingLabel;
  protected busy = signal(false);
  protected error = signal('');
  private auth = inject(AccountService);
  ngOnInit() {
    void this.load();
  }
  protected async load(driverId?: string) {
    this.busy.set(true);
    this.error.set('');
    try {
      if (driverId) await this.auth.call('favorites/remove', { driverId });
      this.list.set(await this.auth.call<Favorite[]>('favorites'));
    } catch (e) {
      this.error.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  selector: 'wasla-driver-rating',
  imports: [BadgeList],
  template: '<p>{{text()}}</p>@if(badges();as b){<wasla-badges [badges]="b"/>}',
})
export class DriverRating {
  private auth = inject(AccountService);
  protected badges = signal<Badges | null>(null);
  protected text = signal('جاري تحميل التقييم…');
  async ngOnInit() {
    try {
      const result = await this.auth.call<{ rating: Rating; badges: Badges }>('driver/rating');
      this.badges.set(result.badges);
      this.text.set(ratingLabel(result.rating));
    } catch (e) {
      this.text.set(message(e));
    }
  }
}
