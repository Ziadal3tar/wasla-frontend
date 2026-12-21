import { PHASES } from './order.model';
import { Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AccountService, message } from './account.service';
import { dateTime } from './demo';

const sanctions = {
  none: 'بدون عقوبة',
  notice: 'تنبيه',
  warning: 'تحذير',
  temporary: 'إيقاف مؤقت',
  permanent: 'إيقاف دائم',
};
const categories = {
  conduct: 'سلوك',
  cancellation: 'إلغاء',
  delay: 'تأخير',
  payment: 'التزام مالي',
  safety: 'سلامة جسيمة',
};
const outcomes = { proven: 'مخالفة مثبتة', unproven: 'لم تثبت المخالفة', excused: 'ظرف مقبول' };
const results = {
  lift: 'قُبل الاعتراض ورُفع أثر العقوبة',
  warn: 'خُفّضت العقوبة إلى تحذير',
  uphold: 'تأييد القرار',
};
type Rules = {
  version: number;
  warningAt: number;
  stopAt: number;
  stopHours: number;
  windowDays: number;
  appealHours: number;
  reason: string;
};
type RecordRow = {
  id: number;
  scope: 'driver' | 'orders';
  category: keyof typeof categories;
  reason: string;
  outcome: keyof typeof outcomes;
  orderId: number | null;
  sanction: keyof typeof sanctions;
  occurrence: number;
  policyVersion: number;
  startsAt: string;
  endsAt: string | null;
  appealUntil: string;
  canAppeal: boolean;
  active: boolean;
  paused: boolean;
  appeal: string | null;
  appealedAt: string | null;
  review: keyof typeof results | null;
  result: string | null;
  reviewedAt: string | null;
  ticketId?: number;
  decisionId?: number;
  name?: string;
  target?: string;
  actor?: string;
  evidence?: string;
  reference?: string;
  policy?: Rules;
  reviewer?: string;
  clearance?: string;
  clearedAt?: string;
  safetyReviewer?: string;
  facts?: { phase: string; custody?: string; version: string; expected?: string; arrived?: string };
};
@Component({
  selector: 'wasla-discipline',
  imports: [RouterLink, FormsModule],
  templateUrl: './discipline.html',
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      fieldset {
        min-width: 0;
        margin: 0;
        padding: 0;
        border: none;
      }
      summary {
        cursor: pointer;
        font-weight: 700;
      }
      summary + form {
        margin-top: 1rem;
      }
      small {
        display: block;
      }
      .fields {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
        gap: 0.85rem;
      }
      article[data-active='true'] {
        border-inline-start: 4px solid #a73419;
      }
      textarea {
        min-height: 5rem;
      }
    `,
  ],
})
export class Discipline {
  readonly admin = input(false);
  readonly recordId = input('');
  protected auth = inject(AccountService);
  private route = inject(ActivatedRoute);
  private query = this.route.snapshot.queryParamMap;
  private params = toSignal(this.route.queryParamMap, { initialValue: this.query });
  protected selected = computed(() => (this.admin() ? this.recordId() : this.params().get('decision')));
  protected rows = signal<RecordRow[]>([]);
  protected shown = computed(() =>
    this.selected() ? this.rows().filter((r) => r.id === Number(this.selected())) : this.rows(),
  );
  protected date = dateTime;
  protected phases: Record<string, string> = { ...PHASES, awaiting_offers: 'بانتظار العروض' };
  protected custody: Record<string, string> = {
    driver: 'مع السائق',
    transferred: 'نُقلت بوثيقة',
    declaredDelivered: 'السائق أعلن التسليم',
  };
  protected ok = signal('');
  protected error = signal('');
  protected busy = signal(false);
  protected sanctions = sanctions;
  protected categories = categories;
  protected outcomes = outcomes;
  protected results = results;
  protected rules = signal<Rules | null>(null);
  protected draft: Rules | null = null;
  protected order = Number(this.query.get('order')) || null;
  protected target = this.query.get('target');
  protected ticket = Number(this.query.get('ticket')) || null;
  protected decision = Number(this.query.get('decision')) || null;
  protected reference = '';
  protected scope = this.query.get('scope') === 'orders' ? 'orders' : 'driver';
  protected category = 'conduct';
  protected outcome = 'unproven';
  protected permanent = false;
  protected pause = false;
  protected reason = '';
  protected evidence = '';
  protected reply: Record<number, string> = {};
  protected choice: Record<number, string> = {};
  protected clearance: Record<number, string> = {};
  private attempt = crypto.randomUUID();
  ngOnInit() {
    void this.update();
  }
  protected async update(path?: string, payload?: object) {
    if (this.busy() || this.auth.demo) return;
    this.busy.set(true);
    this.error.set('');
    this.ok.set('');
    try {
      if (path) {
        const saved = await this.auth.call<{ id?: number }>(path, payload);
        this.ok.set(saved.id ? 'تم الحفظ في سجل القرار #' + saved.id : 'تم حفظ السياسة للقرارات الجديدة');
        if (path === 'admin/violations') {
          this.attempt = crypto.randomUUID();
          this.reason = '';
          this.evidence = '';
          this.reference = '';
          this.pause = this.permanent = false;
          this.outcome = 'unproven';
        }
      }
      if (this.admin()) {
        const p = await this.auth.call<Rules>('admin/discipline');
        this.rules.set(p);
        this.draft = { ...p, reason: '' };
      }
      this.rows.set(await this.auth.call<RecordRow[]>(this.admin() ? 'admin/violations' : 'violations'));
    } catch (e) {
      this.error.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
  protected submit() {
    const grave = this.category === 'safety' && this.outcome === 'proven';
    void this.update('admin/violations', {
      attempt: this.attempt,
      policyVersion: this.rules()!.version,
      scope: this.scope,
      category: this.category,
      outcome: this.outcome,
      ...(this.target
        ? { target: this.target, externalRef: this.reference }
        : {
            orderId: this.order,
            ticketId: this.ticket || undefined,
            decisionId: this.decision || undefined,
          }),
      reason: this.reason,
      evidence: this.evidence,
      permanent: grave && this.permanent,
      pause: grave && !this.target && this.pause,
    });
  }
  protected review(row: RecordRow) {
    const reason = this.reply[row.id];
    if (this.admin())
      void this.update('admin/violations/' + row.id + '/review', { outcome: this.choice[row.id], reason });
    else void this.update('violations/' + row.id + '/appeal', { reason });
  }
}
