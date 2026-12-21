import { Component, computed, effect, inject, Injectable, isDevMode, signal, untracked } from '@angular/core';
import { AccountService } from './account.service';
import { descriptions } from './communication';

type Kind = keyof typeof descriptions;
type Config = { publicKey: string | null; binding: string; kinds: Kind[]; endpointHash: string | null };
const all = Object.keys(descriptions) as Kind[];
async function fingerprint(endpoint: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}
@Injectable({ providedIn: 'root' })
export class DevicePush {
  private auth = inject(AccountService);
  private account = computed(() =>
    !this.auth.demo && !this.auth.admin() ? this.auth.remote()?.id : undefined,
  );
  private revision = 0;
  private config?: Config;
  private registration?: ServiceWorkerRegistration;
  readonly supported =
    !isDevMode() &&
    isSecureContext &&
    'Notification' in window &&
    'PushManager' in window &&
    'serviceWorker' in navigator;
  readonly busy = signal(false);
  readonly active = signal(false);
  readonly ready = signal(false);
  readonly status = signal('');
  readonly kinds = signal(all);
  constructor() {
    if (!this.supported) return;
    effect(() => {
      this.account();
      untracked(() => {
        this.revision++;
        this.reset();
        void this.refresh();
      });
    });
    const sync = () => void this.refresh();
    window.addEventListener('online', sync);
    window.addEventListener('focus', sync);
    navigator.permissions
      ?.query({ name: 'notifications' })
      .then((p) => (p.onchange = sync))
      .catch(() => {});
  }
  private reset() {
    this.config = undefined;
    this.active.set(false);
    this.ready.set(false);
    this.busy.set(false);
    this.kinds.set(all);
    this.status.set('');
  }
  async refresh() {
    if (!this.supported || !this.account() || this.busy()) return;
    if (this.auth.portfolio()) {
      this.status.set('إشعارات الجولة متاحة داخل وصلة فقط.');
      return;
    }
    const revision = ++this.revision;
    try {
      const cfg = await this.auth.call<Config>('push/config');
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) => setTimeout(reject, 10000)),
      ]);
      const sub =
        Notification.permission === 'granted' ? await registration.pushManager.getSubscription() : null;
      const hash = sub ? await fingerprint(sub.endpoint) : null;
      if (revision !== this.revision) return;
      this.config = cfg;
      this.registration = registration;
      const denied = Notification.permission !== 'granted';
      if (cfg.endpointHash && (denied || hash !== cfg.endpointHash)) {
        await this.disable(cfg);
        if (revision !== this.revision) return;
      }
      this.active.set(!!cfg.endpointHash && !denied && hash === cfg.endpointHash);
      this.kinds.set(cfg.kinds.length ? cfg.kinds : all);
      this.ready.set(!!cfg.publicKey && Notification.permission !== 'denied');
      this.status.set(
        !cfg.publicKey
          ? 'إرسال إشعارات الجهاز غير مفعّل على الخادم.'
          : Notification.permission === 'denied'
            ? 'الإذن مرفوض. غيّر إعدادات الإشعارات للموقع من المتصفح.'
            : '',
      );
    } catch {
      if (revision === this.revision) {
        this.ready.set(false);
        this.status.set('تعذّر التحقق من إعدادات الإشعارات. جرّب تاني.');
      }
    }
  }
  toggle(kind: Kind) {
    this.kinds.update((k) => (k.includes(kind) ? k.filter((i) => i !== kind) : [...k, kind]));
  }
  private async disable(cfg: Config) {
    await this.auth.call('push/disable', { binding: cfg.binding });
    navigator.serviceWorker.controller?.postMessage({ type: 'wasla:clear' });
  }
  async save(enable: boolean) {
    const cfg = this.config,
      reg = this.registration;
    if (!cfg || !reg || this.busy()) return;
    const revision = ++this.revision;
    this.busy.set(true);
    this.status.set('');
    try {
      if (enable && cfg.publicKey) {
        const permission =
          Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
        if (permission !== 'granted') {
          this.status.set('لم يتم منح الإذن. راجع إعدادات الإشعارات للموقع.');
          return;
        }
        const key = Uint8Array.from(atob(cfg.publicKey.replace(/-/g, '+').replace(/_/g, '/')), (s) =>
          s.charCodeAt(0),
        );
        let sub = await reg.pushManager.getSubscription();
        if (
          sub?.options.applicationServerKey &&
          String(new Uint8Array(sub.options.applicationServerKey)) !== String(key)
        ) {
          await sub.unsubscribe();
          sub = null;
        }
        sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        if (revision !== this.revision) return;
        await this.auth.call('push/device', {
          binding: cfg.binding,
          kinds: this.kinds(),
          subscription: { endpoint: sub.endpoint, keys: sub.toJSON().keys },
        });
      } else {
        await this.disable(cfg);
        const sub = await reg.pushManager.getSubscription();
        if (sub && cfg.endpointHash === (await fingerprint(sub.endpoint)))
          await sub.unsubscribe().catch(() => false);
      }
      if (revision !== this.revision) return;
      this.busy.set(false);
      await this.refresh();
    } catch {
      if (revision === this.revision) this.status.set('تعذّر حفظ إعدادات الجهاز. تأكد من الاتصال وجرّب تاني.');
    } finally {
      if (revision === this.revision) this.busy.set(false);
    }
  }
}

@Component({
  selector: 'wasla-device-push',
  styles: [
    'details{padding-block: .75rem} summary{cursor:pointer;font-weight:700} label{display:flex;align-items:center;gap:.65rem;min-height:44px} input[type=checkbox]{width:1.2rem;height:1.2rem;accent-color:#27614d}',
  ],
  template: `<details class="panel" (toggle)="opened($event)">
    <summary>إشعارات الجهاز · {{ push.active() ? 'مفعّلة' : 'متوقفة' }}</summary>
    <p>
      تحديث عام على شاشة القفل، من غير تفاصيل خاصة. الاختيار للجهاز الحالي طول مدة الجلسة. كل الإشعارات بتفضل
      في المركز.
    </p>
    @if (!push.supported) {
      <p>
        الإشعارات غير متاحة هنا. افتح نسخة التطبيق الآمنة من متصفح مدعوم. على iPhone أضف وصلة للشاشة الرئيسية
        وافتحه منها.
      </p>
    } @else {
      <p role="status">{{ push.busy() ? 'جارٍ الحفظ…' : push.status() }}</p>
      @if (push.active()) {
        <button class="button secondary" [disabled]="push.busy()" (click)="push.save(false)">
          إيقاف على الجهاز
        </button>
      }
      @if (push.ready()) {
        <details>
          <summary>أنواع الإشعارات ({{ push.kinds().length }})</summary>
          @for (kind of kinds; track kind) {
            <label
              ><input
                type="checkbox"
                [disabled]="push.busy()"
                [checked]="push.kinds().includes(kind)"
                (change)="push.toggle(kind)"
              />{{ labels[kind] }}</label
            >
          }
        </details>
        <button
          class="button primary"
          [disabled]="push.busy() || !push.kinds().length"
          (click)="push.save(true)"
        >
          {{ push.active() ? 'حفظ الاختيارات' : 'تفعيل إشعارات الجهاز' }}
        </button>
      } @else {
        <button class="text-link" (click)="push.refresh()">إعادة التحقق</button>
      }
    }
  </details>`,
})
export class PushSettings {
  protected push = inject(DevicePush);
  protected kinds = all;
  protected labels = descriptions;
  protected opened(event: Event) {
    if ((event.target as HTMLDetailsElement).open) void this.push.refresh();
  }
}
