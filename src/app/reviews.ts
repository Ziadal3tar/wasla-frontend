import { boardTitle } from './dashboard';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Component, inject, signal } from '@angular/core';
import { AccountService, Member, message } from './account.service';
import { DRIVER_STATES } from './driver.model';
import { SERVICES, PAYMENT_LABELS } from './order.model';
import { AdminFrame } from './admin-frame';

@Component({
  selector: 'wasla-reviews',
  imports: [AdminFrame, RouterLink],
  template: ` <wasla-admin-frame>
    <section class="container flow-page flow-stack">
      <h1 tabindex="-1">الحسابات وطلبات المراجعة</h1>
      @if (board) {
        <h2>
          {{ title }}
          @if (total() !== null) {
            · {{ total() }} نتيجة
          }
        </h2>
        <a class="text-link" routerLink="/admin/accounts">كل الحسابات</a>
      }
      <p>قرار القيادة مستقل عن توثيق الهوية. مراجعة المستندات لها صلاحية منفصلة.</p>
      <div class="action-row">
        <button class="button secondary" [disabled]="busy() || !offset" (click)="load(offset - size)">
          السابق
        </button>
        <button class="button secondary" [disabled]="busy()" (click)="load(offset)">تحديث</button>
        <button
          class="button secondary"
          [disabled]="busy() || (board ? offset + size >= (total() ?? 0) : rows().length < size)"
          (click)="load(offset + size)"
        >
          التالي
        </button>
      </div>
      @if (feedback()) {
        <p class="feedback" role="status">{{ feedback() }}</p>
      }
      @for (a of rows(); track a.id + ':' + a.version) {
        <article class="panel flow-stack">
          <h2>
            {{ a.name }} · <bdi>{{ a.phone }}</bdi> {{ a.suspended ? '· موقوف' : '' }}
          </h2>
          @if (auth.remote()?.permissions?.review) {
            <a
              class="text-link"
              routerLink="/admin/appeals"
              [queryParams]="{ target: a.id, scope: a.driver ? 'driver' : 'orders' }"
              >مراجعة واقعة خارج الطلبات</a
            >
          }
          <p>رقم الموبايل {{ a.phoneVerified ? 'موثّق' : 'غير موثّق' }}</p>
          <p>مراجعة الهوية {{ labels[a.verification] }} {{ a.verificationNote }}</p>
          @if (a.driver; as d) {
            <h3>السائق · {{ states[d.status].label }}</h3>
            <p>{{ d.reviewNote }}</p>
            @for (
              p of [d, d.changeRequest?.status === 'pending' ? d.changeRequest?.data : null];
              track $index
            ) {
              @if (p) {
                <p>
                  {{ $index ? 'تعديل مقترح · ' : '' }}{{ p.name }} · {{ p.village }} · {{ p.vehicle }}
                  @for (s of p.services; track $index) {
                    · {{ services[s].label }}
                  }
                  @for (m of p.payments; track $index) {
                    · {{ payments[m] }}
                    @if (m === 'wallet' && p.walletPhone) {
                      <bdi dir="ltr">{{ p.walletPhone }}</bdi>
                    }
                  }
                </p>
              }
            }
          }
          @if(choices(a).length){<label class="field">سبب القرار<input #reason required maxlength="500" /></label>
          <div class="action-row">
            @for (op of choices(a); track op[0] + op[1]) {
              <button class="button secondary" [disabled]="busy()" (click)="review(a, reason.value, op)">
                {{ op[2] }}
              </button>
            }
          </div>} @else {<small>حساب محمي من الإيقاف في نسخة العرض.</small>}
        </article>
      } @empty {
        @if (busy() || !feedback()) {
          <p>{{ busy() ? 'جاري التحميل…' : 'لا توجد حسابات في هذه الصفحة.' }}</p>
        }
      }
    </section>
  </wasla-admin-frame>`,
})
export class Reviews {
  auth = inject(AccountService);
  states = DRIVER_STATES;
  services = SERVICES;
  payments = PAYMENT_LABELS;
  labels = {
    unverified: 'غير موثّق',
    'needs-info': 'استكمال',
    pending: 'قيد المراجعة',
    verified: 'موثّق',
    rejected: 'مرفوض',
  };
  rows = signal<Member[]>([]);
  busy = signal(false);
  feedback = signal('');
  board = inject(ActivatedRoute).snapshot.paramMap.get('board');
  title = boardTitle(this.board ?? '', 'accounts');
  size = this.board ? 10 : 50;
  total = signal<number | null>(null);
  offset = 0;
  constructor() {
    void this.load(0);
  }
  async load(offset: number) {
    this.busy.set(true);
    this.feedback.set('');
    try {
      if (this.board) {
        if (!this.title) {
          this.feedback.set('الفلتر غير صحيح');
          return;
        }
        const data = await this.auth.call<{ rows: Member[]; total: number }>(
          'admin/dashboard/list?board=' + encodeURIComponent(this.board) + '&page=' + (1 + offset / 10),
        );
        this.total.set(data.total);
        this.rows.set(data.rows);
      } else this.rows.set(await this.auth.call<Member[]>('admin/accounts?offset=' + offset));
      this.offset = offset;
    } catch (e) {
      this.total.set(null);
      this.rows.set([]);
      this.feedback.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
  choices(a: Member) {
    const ops: string[][] = [];
    const add = (kind: string, label: string) =>
      ops.push(
        [kind, 'approved', 'اعتماد ' + label],
        [kind, 'needs-info', 'استكمال ' + label],
        [kind, 'rejected', 'رفض ' + label],
      );
    
    const d = a.driver;
    if (d?.status === 'waiting') ops.push(['driver', 'reviewing', 'بدء المراجعة']);
    if (d?.status === 'waiting' || d?.status === 'reviewing') add('driver', 'السائق');
    if (d?.status === 'approved') {
      if (d.changeRequest?.status === 'pending') add('change', 'التعديل');
      ops.push(['driver', 'suspended', 'إيقاف القيادة']);
    }
    if (d?.status === 'suspended') ops.push(['driver', 'approved', 'إعادة القيادة']);
    ops.push([
      'account',
      a.suspended ? 'active' : 'suspended',
      a.suspended ? 'تنشيط الحساب' : 'إيقاف الحساب',
    ]);
    return this.auth.portfolio() ? ops.filter(([kind,status]) => kind !== 'account' && status !== 'suspended') : ops;
  }
  async review(a: Member, reason: string, [kind, status]: string[]) {
    if (!reason.trim()) {
      this.feedback.set('اكتب سبب القرار.');
      return;
    }
    this.busy.set(true);
    try {
      const updated = await this.auth.call<Member>('admin/decision', {
        id: a.id,
        version: a.version,
        kind,
        status,
        reason,
      });
      if (this.board) await this.load(0);
      else this.rows.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
      this.feedback.set('تم تسجيل القرار.');
    } catch (e) {
      this.feedback.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
}
