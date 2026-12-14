import { Subject } from 'rxjs';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { Socket } from 'socket.io-client';
import { AccountService, message } from './account.service';

export const descriptions = {
  violation: 'صدر قرار مراجعة واقعة',
  violationReview: 'صدرت نتيجة اعتراضك على المخالفة',
  caseQuestion: 'مطلوب توضيح للشكوى',
  caseDecision: 'صدر قرار الشكوى',
  caseFinal: 'صدرت نتيجة الاعتراض',
  offer: 'وصل عرض جديد',
  offerChanged: 'اتغيّر سعر العرض أو وقت الوصول',
  invitation: 'وصلتك دعوة لطلب مباشر',
  declined: 'السائق اعتذر عن الطلب المباشر',
  replyExpired: 'انتهت مهلة الرد على الطلب المباشر',
  offerExpired: 'انتهت صلاحية العرض المباشر',
  notChosen: 'اختار العميل سائقًا آخر',
  cancelled: 'تم إلغاء الطلب',
  reminder: 'تذكير بالحجز',
  assigned: 'تم تأكيد اختيار السائق',
  message: 'رسالة جديدة',
  arrive: 'السائق أعلن وصوله',
  propose: 'تعديل مشتريات بانتظار موافقتك',
  approve: 'وافق العميل على التعديل',
  reject: 'رفض العميل التعديل',
  withdraw: 'سحب السائق التعديل',
  complete: 'السائق أعلن إتمام الخدمة',
};
export type Notice = {
  ticketId?: number;
  violationId?: number;
  id: number;
  orderId?: number;
  audience: 'customer' | 'driver';
  event: keyof typeof descriptions;
  scheduledAt?: string;
  createdAt: string;
  read: boolean;
};
type Page = { refreshAfterMs: number | null; rows: Notice[]; unread: number; more: boolean };

@Injectable({ providedIn: 'root' })
export class Communication {
  private auth = inject(AccountService);
  private account = computed(() =>
    !this.auth.demo && !this.auth.admin() ? this.auth.remote()?.id : undefined,
  );
  private socket?: Socket;
  private thread?: { id: number; sync: () => void };
  private revision = 0;
  private expiry?: ReturnType<typeof setTimeout>;
  readonly orderChanges = new Subject<number | null>();
  readonly connected = signal(false);
  readonly watching = signal(false);
  readonly unread = signal(0);
  readonly page = signal<Notice[]>([]);
  readonly more = signal(false);
  readonly error = signal('');
  readonly loading = signal(false);
  constructor() {
    effect((cleanup) => {
      const id = this.account();
      clearTimeout(this.expiry);
      this.revision++;
      this.page.set([]);
      this.unread.set(0);
      this.error.set('');
      this.loading.set(false);
      this.more.set(false);
      if (!id) return;
      untracked(() => void this.refresh());
      let active = true;
      void import('socket.io-client')
        .then(({ io }) => {
          if (!active) return;
          const origin=this.auth.tour().socketOrigin;
          const s = (this.socket = io(origin,{
            transports: ['websocket'],autoConnect:false,
            auth:origin?(done)=>{void this.auth.call<{ticket:string}>('portfolio/socket',{}).then(pass=>done(pass)).catch(()=>done({}))}:undefined
          }));
          let connectedBefore = false;
          s.on('order:changed', ({ orderId }: { orderId: number }) => this.orderChanges.next(orderId));
          s.on('connect', () => {
            this.connected.set(true);
            if (connectedBefore) this.orderChanges.next(null);
            connectedBefore = true;
            this.subscribe();
            void this.refresh();
          });
          s.on('disconnect', (reason) => {
            this.connected.set(false);
            this.watching.set(false);
            if (reason === 'io server disconnect' && active) {
              this.thread?.sync();
              void this.refresh();
            }
          });
          s.on('inbox:changed', () => void this.refresh());
          s.on('chat:changed', (data: { orderId: number }) => {
            if (this.thread?.id === data.orderId) this.thread.sync();
          });
          s.connect();
        })
        .catch(() => this.connected.set(false));
      const reconnect = () => {
        this.socket?.connect();
        this.thread?.sync();
        void this.refresh();
      };
      const fallback=this.auth.portfolio()?setInterval(()=>{
        if(!document.hidden&&navigator.onLine){void this.refresh();this.thread?.sync();this.orderChanges.next(null)}
      },12000):undefined;
      window.addEventListener('online', reconnect);
      cleanup(() => {
        clearInterval(fallback);
        active = false;
        window.removeEventListener('online', reconnect);
        this.socket?.removeAllListeners().disconnect();
        this.socket = undefined;
        this.connected.set(false);
        this.watching.set(false);
      });
    });
  }
  private subscribe() {
    const thread = this.thread,
      s = this.socket;
    if (!thread || !s?.connected) return;
    s.timeout(6000).emit('watch', thread.id, (e: unknown, ack?: { ok: boolean }) => {
      if (this.thread !== thread || s !== this.socket) return;
      this.watching.set(!e && !!ack?.ok);
      thread.sync();
    });
  }
  watch(id: number, sync: () => void) {
    const thread = (this.thread = { id, sync });
    this.subscribe();
    return () => {
      if (this.thread !== thread) return;
      if (this.socket?.connected) this.socket.emit('unwatch');
      this.thread = undefined;
      this.watching.set(false);
    };
  }
  async refresh(older = false) {
    if (!this.account()) return;
    const v = ++this.revision,
      previous = older ? this.page() : [];
    this.loading.set(true);
    try {
      const page = await this.auth.call<Page>(
        'notifications' + (previous.length ? '?before=' + previous.at(-1)!.id : ''),
      );
      if (v !== this.revision) return;
      clearTimeout(this.expiry);
      if (page.refreshAfterMs != null)
        this.expiry = setTimeout(() => void this.refresh(), Math.min(2147483647, page.refreshAfterMs + 50));
      this.page.set([...previous, ...page.rows]);
      if (!older && !document.hidden && document.hasFocus() && this.socket?.connected)
        this.socket.emit('inbox:visible',page.rows.filter(n=>!n.read).slice(0,50).map(n=>n.id));
      this.unread.set(page.unread);
      this.more.set(page.more);
      this.error.set('');
    } catch (e) {
      if (v === this.revision) this.error.set(message(e));
    } finally {
      if (v === this.revision) this.loading.set(false);
    }
  }
  async mark(entry: Notice) {
    try {
      await this.auth.call('notifications/' + entry.id + '/read', {});
      await this.refresh();
      return true;
    } catch (e) {
      this.error.set(message(e));
      return false;
    }
  }
}
