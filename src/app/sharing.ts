import { Component, signal, inject, input, HostListener, ChangeDetectorRef } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AccountService, message } from './account.service';
import { dateTime } from './demo';
import { ServiceKind, SERVICES, PHASES } from './order.model';

type View = {
  kind: ServiceKind;
  phase: keyof typeof PHASES;
  driver: string;
  vehicle: string;
  destination: string;
  startedAt: string | null;
};
type Preview = { data: View; expiresAt: string | null; minutes: number; token?: string };

@Component({
  selector: 'wasla-shared-card',
  template: ` @let v = data();
    <div class="flow-stack">
      <div class="compact-row">
        <h2>{{ services[v.kind].label }}</h2>
        <strong class="order-status" data-state="waiting">{{ phases[v.phase] }}</strong>
      </div>
      <dl class="summary-grid">
        <div>
          <dt>السائق</dt>
          <dd>{{ v.driver }}</dd>
        </div>
        <div>
          <dt>المركبة</dt>
          <dd>{{ v.vehicle }}</dd>
        </div>
        <div>
          <dt>قرية الوجهة</dt>
          <dd>{{ v.destination }}</dd>
        </div>
        @if (v.startedAt) {
          <div>
            <dt>بداية المشوار بتوقيت مصر</dt>
            <dd>{{ date(v.startedAt) }}</dd>
          </div>
        }
      </dl>
      <p class="muted">دي آخر حالة مسجّلة في وصلة. مفيش تتبّع مباشر لموقع السائق.</p>
    </div>`,
})
export class SharedCard {
  data = input.required<View>();
  services = SERVICES;
  date = dateTime;
  phases = {
    ...PHASES,
    arrived: 'السائق أقرّ بالوصول',
    started: 'السائق سجّل بدء المشوار',
    purchased: 'السائق سجّل الشراء',
    collected: 'السائق سجّل استلام الطرد',
    completed: 'السائق أعلن الإتمام',
  };
}

@Component({
  selector: 'wasla-share',
  imports: [SharedCard],
  template: ` <section class="panel flow-stack">
    <button type="button" class="button secondary" [attr.aria-expanded]="open()" (click)="toggle()">
      مشاركة الطلب مع شخص موثوق
    </button>
    @if (open()) {
      @if (info(); as current) {
        <h3>معاينة ما يراه حامل الرابط</h3>
        <small
          >قد تتغير الحالة أثناء الخدمة.
          <button class="text-link" [disabled]="busy()" (click)="run()">تحديث المعاينة</button></small
        >
        <wasla-shared-card [data]="current.data" />
        @if (current.expiresAt) {
          <p>ينتهي الرابط {{ date(current.expiresAt) }} بتوقيت مصر.</p>
          @if (!url() && !completed()) {
            <p>الرابط نشط. لو محتاج تنسخه من جديد بعد إغلاق الصفحة، جدّده أولًا.</p>
          }
          @if (url()) {
            <button class="button primary" [disabled]="busy()" (click)="copy()">انسخ الرابط</button>
            @if (manual()) {
              <input
                aria-label="رابط المشاركة"
                readonly
                dir="ltr"
                [value]="url()"
                (focus)="$any($event.target).select()"
              />
            }
          }
        }
        <p class="muted">
          أي شخص معه الرابط يقدر يفتحه بدون حساب. الإلغاء يمنع القراءات التالية، وقد يحتفظ المشاهد بما رآه من
          قبل.
        </p>
        @if (!completed()) {
          <p>صلاحية الرابط الجديد {{ current.minutes }} دقيقة من الإنشاء{{ auth.portfolio() ? " أو حتى نهاية الجولة، أيهما أقرب" : "" }}. التجديد يبطل الرابط السابق فورًا.</p>
          <button class="button secondary" [disabled]="busy()" (click)="run('issue')">
            {{ current.expiresAt ? 'جدّد الرابط وأبطل السابق' : 'أنشئ رابط المشاركة' }}
          </button>
        }
        @if (current.expiresAt) {
          <button class="button secondary" [disabled]="busy()" (click)="run('revoke')">إلغاء المشاركة</button>
        } @else if (completed()) {
          <p>انتهت الخدمة ولا توجد مشاركة نشطة.</p>
        }
      }
      @if (busy()) {
        <p role="status">جارٍ التحديث…</p>
      }
      @if (note()) {
        <p role="status" class="feedback">{{ note() }}</p>
      }
      @if (!info() && !busy()) {
        <button class="button secondary" (click)="run()">تحديث حالة المشاركة</button>
      }
    }
  </section>`,
})
export class SharePanel {
  id = input.required<number>();
  completed = input(false);
  auth = inject(AccountService);
  open = signal(false);
  info = signal<Preview | null>(null);
  busy = signal(false);
  note = signal('');
  manual = signal(false);
  url = signal('');
  date = dateTime;
  private generation = 0;
  ngOnChanges() {
    this.generation++;
    this.open.set(false);
    this.info.set(null);
    this.url.set('');
    this.busy.set(false);
  }
  toggle() {
    if (this.busy()) return;
    this.open.update((v) => !v);
    if (this.open()) void this.run();
  }
  async run(action?: 'issue' | 'revoke') {
    const n = ++this.generation;
    this.busy.set(true);
    this.note.set('');
    this.manual.set(false);
    if (action) this.url.set('');
    try {
      const path = 'orders/' + this.id() + '/share';
      const result = await this.auth.call<Preview>(path, action ? { action } : undefined);
      if (n !== this.generation) return;
      if (action === 'revoke') {
        this.info.set(null);
        this.note.set('تم إلغاء المشاركة. الرابط السابق لم يعد يفتح بيانات الطلب.');
      } else {
        const { token, ...info } = result;
        if (token) this.url.set(location.origin + '/shared#' + token);
        else if (this.info()?.expiresAt !== info.expiresAt || !info.expiresAt) this.url.set('');
        this.info.set(info);
      }
    } catch (e) {
      if (n === this.generation) {
        this.info.set(null);
        this.url.set('');
        this.note.set(message(e));
      }
    } finally {
      if (n === this.generation) this.busy.set(false);
    }
  }
  async copy() {
    try {
      await navigator.clipboard.writeText(this.url());
      this.note.set('تم نسخ الرابط.');
    } catch {
      this.manual.set(true);
      this.note.set('حدّد الرابط وانسخه يدويًا.');
    }
  }
}

@Component({
  selector: 'wasla-visitor',
  imports: [SharedCard],
  template: ` <div class="container flow-page flow-stack" style="max-width:42rem">
    <header class="flow-heading">
      <p class="flow-kicker">متابعة مؤقتة</p>
      <h1>طلب مشترك معك</h1>
    </header>
    <section class="panel flow-stack">
      @if (view(); as v) {
        <wasla-shared-card [data]="v.data" />
        <p>تنتهي المشاركة {{ date(v.expiresAt) }} بتوقيت مصر.</p>
      }
      @if (status()) {
        <p role="status">{{ status() }}</p>
      }
      <button class="button secondary" (click)="refresh()">تحديث الحالة</button>
    </section>
  </div>`,
})
export class VisitorPage {
  private route = inject(ActivatedRoute);
  private cd = inject(ChangeDetectorRef);
  private token = '';
  private seq = 0;
  private poll?: ReturnType<typeof setTimeout>;
  private expiry?: ReturnType<typeof setTimeout>;
  view = signal<{ data: View; expiresAt: string } | null>(null);
  status = signal('');
  date = dateTime;
  private sub = this.route.fragment.subscribe((fragment) => {
    this.clear();
    this.token = fragment ?? '';
    void this.refresh();
  });
  private clear() {
    this.seq++;
    clearTimeout(this.poll);
    clearTimeout(this.expiry);
    this.view.set(null);
  }
  ngOnDestroy() {
    this.sub.unsubscribe();
    this.clear();
  }
  @HostListener('window:pagehide') hide() {
    this.clear();
    this.cd.detectChanges();
  }
  @HostListener('window:offline') offline() {
    this.clear();
    this.status.set('الاتصال مقطوع. نحتاج اتصالًا للتحقق من صلاحية الرابط.');
  }
  @HostListener('document:visibilitychange') visibility() {
    if (document.hidden) this.hide();
    else void this.refresh();
  }
  @HostListener('window:online')
  @HostListener('window:pageshow')
  async refresh() {
    clearTimeout(this.poll);
    if (!navigator.onLine) {
      this.offline();
      return;
    }
    const n = ++this.seq,
      start = performance.now();
    const closed = 'الرابط غير صالح أو انتهت مدته أو ألغى صاحبه المشاركة.';
    if (!/^[A-Za-z0-9_-]{43}$/.test(this.token)) {
      this.clear();
      this.status.set(closed);
      return;
    }
    if (!this.view()) this.status.set('جارٍ التحقق من الرابط…');
    try {
      const response = await fetch('/api/shared/read', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json', 'ngsw-bypass': 'true' },
        body: JSON.stringify({ token: this.token }),
        signal: AbortSignal.timeout(8000),
      });
      if (n !== this.seq) return;
      if (response.status === 404 || response.status === 400) {
        this.clear();
        this.status.set(closed);
        return;
      }
      if (!response.ok) throw Error();
      const result = await response.json();
      if (n !== this.seq) return;
      const ttl = result.remainingMs - (performance.now() - start);
      if (ttl <= 0) {
        this.clear();
        this.status.set(closed);
        return;
      }
      clearTimeout(this.expiry);
      this.expiry = setTimeout(() => {
        this.clear();
        this.status.set(closed);
      }, ttl);
      this.status.set('');
      this.view.set(result);
    } catch {
      if (n !== this.seq) return;
      this.view.set(null);
      this.status.set('تعذّر التحقق من المشاركة. راجع الاتصال وحاول تاني.');
    }
    if (n === this.seq && !document.hidden) this.poll = setTimeout(() => void this.refresh(), 5000);
  }
}
