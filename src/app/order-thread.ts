import { Component, HostListener, inject, input, signal, viewChild, ElementRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AccountService, message } from './account.service';
import { Communication } from './communication';
import { dateTime } from './demo';
import { HttpErrorResponse } from '@angular/common/http';

type Kind = 'invoice' | 'product';
type Entry = { id: number; mine: boolean; text: string; attachment: Kind | null; createdAt: string };
type Page = { rows: Entry[]; open: boolean; more: boolean };
type Draft = { attempt: string; text: string; image?: { kind: Kind; data: string } };

@Component({
  selector: 'wasla-order-thread',
  imports: [FormsModule],
  templateUrl: './order-thread.html',
  styles: [
    `
      :host {
        display: block;
        min-width: 0;
      }
      .chat-list {
        max-height: 44rem;
        overflow: auto;
        overflow-wrap: anywhere;
        grid-template-columns: minmax(0, 1fr);
      }
      .chat-list a {
        display: grid;
        gap: 0.35rem;
        margin-block: 0.3rem;
      }
      .chat-list img {
        width: 100%;
        max-width: 18rem;
        max-height: 15rem;
        object-fit: contain;
      }
      .chat-list p {
        white-space: pre-wrap;
      }
      input[type='file'] {
        width: 100%;
        min-width: 0;
      }
    `,
  ],
})
export class OrderThread {
  readonly orderId = input.required<number>();
  readonly driver = input.required<boolean>();
  readonly shopping = input.required<boolean>();
  readonly closed = input.required<boolean>();
  protected auth = inject(AccountService);
  protected live = inject(Communication);
  protected date = dateTime;
  protected rows = signal<Entry[]>([]);
  protected open = signal(false);
  protected older = signal(false);
  protected error = signal('');
  protected sending = signal(false);
  protected failed = signal('');
  protected draft = '';
  protected kind: Kind = 'product';
  protected file?: File;
  protected retry?: Draft;
  private generation = 0;
  private reading = false;
  private queued = false;
  private unsubscribe?: () => void;
  private previous = 0;
  private list = viewChild<ElementRef<HTMLUListElement>>('list');
  private pinned = true;
  protected rememberPosition(el: HTMLUListElement) {
    this.pinned = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  }
  protected follow() {
    if (!this.pinned) return;
    // Wait for Angular to render new rows before measuring the scroll height.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = this.list()?.nativeElement;
      if (el && this.pinned) el.scrollTop = el.scrollHeight;
    }));
  }
  ngOnChanges() {
    if (this.previous === this.orderId()) return;
    this.pinned = true;
    this.previous = this.orderId();
    this.generation++;
    this.unsubscribe?.();
    this.rows.set([]);
    this.older.set(false);
    this.open.set(false);
    this.reading = this.queued = false;
    this.draft = '';
    this.file = this.retry = undefined;
    this.failed.set('');
    this.sending.set(false);
    this.unsubscribe = this.live.watch(this.orderId(), () => void this.sync());
    void this.sync();
  }
  ngOnDestroy() {
    this.generation++;
    this.unsubscribe?.();
  }
  protected path() {
    return 'orders/' + this.orderId() + '/messages';
  }
  @HostListener('window:focus')
  protected async sync(older = false) {
    if (this.reading) {
      this.queued = true;
      return;
    }
    this.reading = true;
    const version = this.generation;
    try {
      do {
        this.queued = false;
        const current = this.rows(),
          last = current.at(-1)?.id;
        const suffix = older ? '?before=' + current[0].id : last ? '?after=' + last : '';
        const page = await this.auth.call<Page>(this.path() + suffix);
        if (version !== this.generation) return;
        this.error.set('');
        this.open.set(page.open);
        if (!last || older) this.older.set(page.more);
        const unique = new Map([...current, ...page.rows].map((r) => [r.id, r]));
        this.rows.set([...unique.values()].sort((a, b) => a.id - b.id));
        if (!older && page.rows.length) this.follow();
        if (last && !older && page.more) this.queued = true;
        older = false;
      } while (this.queued);
    } catch (e) {
      if (version === this.generation) {
        this.error.set(message(e));
        if (e instanceof HttpErrorResponse && [401, 403, 404].includes(e.status)) {
          this.rows.set([]);
          this.open.set(false);
          this.older.set(false);
        }
      }
    } finally {
      if (version === this.generation) {
        this.reading = false;
        // A reconnect can arrive while a request on the previous transport is failing.
        if (this.queued) void this.sync();
      }
    }
  }
  protected choose(el: HTMLInputElement) {
    this.file = el.files?.[0];
    this.failed.set('');
  }
  protected discard(el?: HTMLInputElement) {
    this.retry = undefined;
    this.failed.set('');
    this.file = undefined;
    if (el) el.value = '';
  }
  protected async send(el?: HTMLInputElement) {
    if (this.sending() || (!this.draft.trim() && !this.file && !this.retry)) return;
    const version = this.generation;
    this.sending.set(true);
    this.failed.set('');
    try {
      if (!this.retry) {
        const body: Draft = { text: this.draft.trim(), attempt: crypto.randomUUID() };
        if (this.file) {
          if (this.file.size > 2097152 || !this.file.size) {
            this.failed.set('اختار صورة بحجم يصل إلى ٢ ميجابايت.');
            return;
          }
          const file = this.file;
          const data = await new Promise<string>((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(String(r.result).split(',')[1]);
            r.onerror = reject;
            r.readAsDataURL(file);
          });
          if (version !== this.generation) return;
          body.image = { kind: this.kind, data };
        }
        this.retry = body;
      }
      await this.auth.call<Entry>(this.path(), this.retry);
      if (version !== this.generation) return;
      this.pinned = true;
      this.discard(el);
      this.draft = '';
      this.follow();
      // Fetch from the last contiguous page, not from the id returned by POST.
      await this.sync();
    } catch (e) {
      if (version !== this.generation) return;
      this.failed.set(message(e));
      if (e instanceof HttpErrorResponse && [400, 403, 404, 409].includes(e.status)) {
        this.retry = undefined;
        void this.sync();
      }
    } finally {
      if (version === this.generation) this.sending.set(false);
    }
  }
}
