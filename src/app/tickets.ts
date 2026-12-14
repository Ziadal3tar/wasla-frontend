import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AccountService, message } from './account.service';
import { dateTime, piasters } from './demo';

const reasons = {
  incident: 'بلاغ أثناء الخدمة',
  delivery: 'تعذّر التسليم',
  custody: 'عهدة معلقة',
  arrival: 'اعتراض على الوصول',
  completion: 'اعتراض على الإتمام',
  price: 'المبلغ المتفق عليه',
  conduct: 'سلوك أحد الطرفين',
  service: 'جودة الخدمة',
};
const states = {
  open: 'قيد المراجعة',
  waiting: 'بانتظار توضيح',
  decided: 'صدر القرار',
  appealed: 'اعتراض قيد المراجعة',
  final: 'صدرت نتيجة المراجعة',
};
const actions = {
  ask: 'طلب توضيح',
  reply: 'توضيح المبلّغ',
  decide: 'قرار المراجعة',
  appeal: 'اعتراض',
  final: 'نتيجة الاعتراض',
};
const purposes = {
  verify_incident: 'التحقق من الواقعة',
  verify_delivery: 'مراجعة التسليم',
  check_agreement: 'مطابقة الاتفاق',
  review_appeal: 'مراجعة الاعتراض',
};
type Summary = {
  id: number;
  orderId: number;
  status: keyof typeof states;
  version: number;
  reason: keyof typeof reasons;
  urgent: boolean;
  updatedAt: string;
  sourceVersion?: number;
  mine: boolean;
  driver: boolean;
  canAppeal: boolean;
  appealUntil?: string;
  settled: boolean;
  custody: boolean;
};
type Entry = {
  id: number;
  kind: keyof typeof actions;
  body: string;
  at: string;
  note?: string;
  author?: 'driver' | 'customer' | 'admin';
  violationId?: number;
  plan?: { kind: 'none' | 'reduce' | 'reinstate'; amount: number };
  appliedAt?: string;
  correctionId?: number;
  accountDecisionId?: string;
};
type Ticket = Summary & {
  custodyAction?: { version: number; action: 'resume' | 'handover'; at: string };
  details?: string;
  files?: number[];
  history: Entry[];
  audit?: { actor: string; purpose: keyof typeof purposes; resource: string; at: string }[];
};
type RecordView = { details: string; history: Entry[]; files: number[] };
type Chat = {
  rows: { id: number; sender: string; text: string; attachment: string | null; createdAt: string }[];
  more: boolean;
};
type Pending = { path: string; body: object; ticket?: number };
@Component({
  selector: 'wasla-tickets',
  imports: [FormsModule, RouterLink],
  templateUrl: './tickets.html',
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      fieldset {
        min-width: 0;
        border: 0;
        padding: 0;
        margin: 0;
      }
      small {
        display: block;
      }
      img {
        max-width: 100%;
        max-height: 21rem;
        object-fit: contain;
      }
      .ticket-list {
        display: grid;
        gap: 1rem;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
      }
      article {
        min-width: 0;
      }
      input[type='file'] {
        min-width: 0;
        width: 100%;
      }
    `,
  ],
})
export class Tickets {
  readonly admin = input(false);
  readonly recordId = input('');
  readonly driverMode = input(false);
  protected auth = inject(AccountService);
  protected grants = this.auth.remote()?.permissions;
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private query = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected selected = computed(
    () => Number(this.admin() ? this.recordId() : this.query().get('ticket')) || 0,
  );
  protected filter = computed(() => Number(this.query().get('order')) || 0);
  protected support = computed(() => (this.driverMode() ? '/drive/support' : '/support'));
  protected date = dateTime;
  protected money = piasters;
  protected reasons = reasons;
  protected labels = states;
  protected actions = actions;
  protected purposes = purposes;
  protected ticket = signal<Ticket | null>(null);
  protected list = signal<Summary[]>([]);
  protected error = signal('');
  protected busy = signal(false);
  protected record = signal<RecordView | null>(null);
  protected chat = signal<Chat | null>(null);
  protected photo = signal('');
  protected pending = signal<Pending | null>(null);
  protected orderId: number | null = null;
  protected reason = 'service';
  protected details = '';
  protected body = '';
  protected note = '';
  protected plan = 'none';
  protected amount: number | null = null;
  protected purpose = '';
  protected ask = false;
  private revision = 0;
  constructor() {
    effect(() => {
      const id = this.selected(),
        order = this.filter(),
        urgent = this.query().get('reason') === 'incident';
      untracked(() => {
        this.orderId = order || null;
        this.reason = urgent ? 'incident' : 'service';
        this.details = '';
        this.reset();
        this.ticket.set(null);
        this.pending.set(null);
        this.list.set([]);
        void this.load(id);
      });
    });
  }
  private reset() {
    this.body = '';
    this.note = '';
    this.plan = 'none';
    this.amount = null;
    this.ask = false;
    this.purpose = '';
    this.clearPrivate();
  }
  protected hasApplied(t: Ticket) {
    return t.history.some((e) => !!e.appliedAt);
  }
  protected clearPrivate() {
    this.record.set(null);
    this.photo.set('');
    this.chat.set(null);
  }
  protected async load(id = this.selected()) {
    const v = ++this.revision;
    this.busy.set(true);
    this.error.set('');
    this.clearPrivate();
    try {
      if (id) {
        const t = await this.auth.call<Ticket>('tickets/' + id);
        if (v === this.revision) {
          if (this.ticket()?.version !== t.version) this.reset();
          this.ticket.set(t);
        }
      } else {
        const rows = await this.auth.call<Summary[]>('tickets');
        if (v === this.revision)
          this.list.set(rows.filter((t) => !this.filter() || this.filter() === t.orderId));
      }
    } catch (e) {
      if (v === this.revision) {
        this.ticket.set(null);
        this.list.set([]);
        this.error.set(message(e));
      }
    } finally {
      if (v === this.revision) this.busy.set(false);
    }
  }
  protected async create(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    if (this.busy()) return;
    if (files.length > 2 || files.some((f) => !f.size || f.size > 2097152)) {
      this.error.set('اختار صورتين على الأكثر، كل صورة حتى ٢ ميجابايت.');
      return;
    }
    const v = this.revision;
    this.busy.set(true);
    try {
      const images = await Promise.all(
        files.map(
          (f) =>
            new Promise<string>((resolve, reject) => {
              const r = new FileReader();
              r.onload = () => resolve(String(r.result).split(',')[1]);
              r.onerror = reject;
              r.readAsDataURL(f);
            }),
        ),
      );
      if (v !== this.revision) return;
      await this.write({
        path: 'tickets',
        body: {
          attempt: crypto.randomUUID(),
          orderId: this.orderId,
          reason: this.reason,
          details: this.details,
          images,
        },
      });
    } catch {
      this.busy.set(false);
      this.error.set('تعذرت قراءة المرفق. اختار الصورة مرة تانية.');
    }
  }
  protected submit(t: Ticket) {
    if (this.busy() || this.pending()) return;
    const kind = this.admin()
      ? t.status === 'appealed'
        ? 'final'
        : this.ask
          ? 'ask'
          : 'decide'
      : t.canAppeal
        ? 'appeal'
        : 'reply';
    const plan =
      this.admin() && kind !== 'ask'
        ? {
            kind: this.plan,
            amount: this.plan === 'reduce' ? Math.round((this.amount ?? 0) * 100) : undefined,
          }
        : undefined;
    void this.write({
      path: 'tickets/' + t.id + '/actions',
      ticket: t.id,
      body: {
        attempt: crypto.randomUUID(),
        version: t.version,
        kind,
        body: this.body,
        note: this.admin() ? this.note.trim() || undefined : undefined,
        plan,
      },
    });
  }
  protected apply(t: Ticket, decisionId: number) {
    void this.write({ path: 'admin/tickets/' + t.id + '/apply', ticket: t.id, body: { decisionId } });
  }
  protected async write(data: Pending) {
    if (this.pending() && (this.busy() || this.pending() !== data)) return;
    this.pending.set(data);
    this.busy.set(true);
    this.error.set('');
    const v = this.revision;
    try {
      const result = await this.auth.call<{ id: number }>(data.path, data.body);
      if (v !== this.revision) return;
      this.pending.set(null);
      this.reset();
      if (data.ticket) await this.load(data.ticket);
      else await this.router.navigate([this.support()], { queryParams: { ticket: result.id } });
    } catch (e) {
      if (v !== this.revision) return;
      if (e instanceof HttpErrorResponse && e.status >= 400 && e.status < 500) {
        this.pending.set(null);
        if (e.status === 409 && data.ticket) {
          this.reset();
          await this.load(data.ticket);
        }
        this.error.set(message(e));
      } else this.error.set('ما قدرناش نأكد الحفظ. أعد نفس المحاولة بأمان.');
    } finally {
      if (v === this.revision) this.busy.set(false);
    }
  }
  protected async inspect(t: Ticket, resource: 'record' | 'messages' | 'image' | 'evidence', item?: number) {
    if (!this.purpose || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    const v = this.revision;
    const path = 'admin/tickets/' + t.id + '/orders/' + t.orderId + '/' + resource;
    const params = '?version=' + t.version + '&purpose=' + this.purpose;
    try {
      if (resource === 'record') {
        const record = await this.auth.call<RecordView>(path + params);
        if (v === this.revision) this.record.set(record);
      } else if (resource === 'messages') {
        const page = await this.auth.call<Chat>(path + params + (item ? '&before=' + item : ''));
        if (v === this.revision)
          this.chat.set({ rows: item ? [...page.rows, ...this.chat()!.rows] : page.rows, more: page.more });
      } else this.photo.set('/api/' + path + '/' + item + params);
    } catch {
      if (v === this.revision) this.privateError();
    } finally {
      if (v === this.revision) this.busy.set(false);
    }
  }
  protected privateError() {
    this.clearPrivate();
    this.error.set('تعذّر الاطلاع. حدّث الشكوى وتأكد من الصلاحية وحالة المراجعة.');
  }
}
