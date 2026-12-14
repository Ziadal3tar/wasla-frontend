import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon, LucideCar, LucideShieldCheck, LucideUserRound } from '@lucide/angular';
import { AccountService, message } from './account.service';
import { isPhone, phoneNumber } from './demo';

type Mode = 'login' | 'register' | 'recover';
const TITLES = { login: 'ادخل حسابك', register: 'اعمل حساب جديد', recover: 'استعادة الحساب' };

@Component({
  selector: 'wasla-auth',
  imports: [FormsModule, RouterLink, LucideDynamicIcon],
  templateUrl: './auth.html',
})
export class AuthPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly focusRole = this.route.snapshot.fragment;
  protected readonly auth = inject(AccountService);
  protected readonly mode = this.route.snapshot.data['mode'] as Mode;
  protected readonly title = TITLES[this.mode];
  protected readonly next = this.safeNext(this.route.snapshot.queryParamMap.get('next'));
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected readonly recovered = signal(false);
  protected readonly dev = this.auth.dev;
  protected factor = '';
  protected phone = '';
  protected name = '';
  protected password = '';
  protected code = '';

  protected roles = [
    { icon: LucideUserRound, name: 'العميل', description: 'أنشئ طلبًا من المعادي وقارن العروض واختر السائق.' },
    { icon: LucideCar, name: 'السائق', description: 'قدّم عرضك على الطلب وتابع التنفيذ حتى الإتمام.' },
    {
      icon: LucideShieldCheck,
      name: 'الإدارة',
      description: 'راجع مؤشرات التشغيل والطلبات والتسويات التجريبية.',
    },
  ];
  protected pending = signal('');
  protected copied = signal('');
  protected async copy(phone: string, password: string) {
    try {
      await navigator.clipboard.writeText(phone + '\\n' + password);
      this.copied.set(phone);
    } catch {
      this.error.set('حدّد الرقم وكلمة المرور لنسخهما يدويًا.');
    }
  }
  protected async enter(phone: string, password: string) {
    if (this.busy()) return;
    this.pending.set(phone);
    this.phone = phone;
    this.password = password;
    this.factor = '';
    await this.submit();
    this.password = '';
    this.pending.set('');
  }
  private safeNext(path: string | null): string {
    return path &&
      /^\/(orders|request|notifications|account|addresses|favorites|verification|support|violations|drive)(\/|\?|$)/.test(
        path,
      )
      ? path
      : '/orders';
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.error.set('');
    if (!isPhone(this.phone)) {
      this.error.set('اكتب رقم موبايل مصري صحيح، محلي أو بمفتاح مصر.');
      return;
    }
    this.busy.set(true);
    try {
      const phone = phoneNumber(this.phone);
      const credentials = { ...(this.factor ? { factor: this.factor } : {}), phone, password: this.password };

      if (this.mode === 'recover') {
        await this.auth.recover('auth/reset', { ...credentials, code: this.code });
        this.password = this.code = '';
        this.recovered.set(true);
        return;
      }
      await this.auth.account(
        'auth/' + this.mode,
        this.mode === 'login' ? credentials : { ...credentials, name: this.name.trim() || undefined },
      );
      await this.router.navigateByUrl(
        this.auth.admin()
          ? '/admin'
          : this.auth.portfolio() && this.auth.remote()?.driver
            ? '/drive'
            : this.next,
      );
    } catch (e) {
      this.error.set(message(e));
    } finally {
      this.busy.set(false);
    }
  }
}
