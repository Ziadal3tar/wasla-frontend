import {PlaceField} from './place-field';
import {PlatformService} from './platform.service';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AccountService, message } from './account.service';
import { DRIVER_STATES, DriverApplication, DriverStatus, Payment } from './driver.model';
import { DriverService } from './driver.service';
import { PAYMENT_LABELS, SERVICES, SERVICE_OPTIONS, ServiceKind } from './order.model';

@Component({
  selector: 'wasla-driver-join',
  imports: [PlaceField, FormsModule, RouterLink],
  templateUrl: './driver-join.html',
})
export class DriverJoin {
  protected readonly drivers = inject(DriverService);
  protected readonly auth = inject(AccountService);
  protected readonly platform=inject(PlatformService);
  protected readonly states = DRIVER_STATES;
  protected readonly types = SERVICE_OPTIONS;
  protected readonly services = SERVICES;
  protected readonly payments = PAYMENT_LABELS;
  protected readonly paymentTypes = ['cash', 'wallet'] as const;
  protected readonly feedback = signal('');
  protected readonly editing = signal(false);
  protected form = this.load();

  private load(): DriverApplication {
    const current = this.drivers.current();
    const profile =
      current?.changeRequest && ['needs-info', 'rejected'].includes(current.changeRequest.status)
        ? current.changeRequest.data
        : current;
    return profile
      ? {
          name: profile.name,
          village: profile.village,
          vehicle: profile.vehicle,
          payments: [...profile.payments],
          walletPhone:profile.walletPhone,
          services: [...profile.services],
          document: profile.document,
        }
      : {
          name: this.auth.portfolio() ? 'سائق تجريبي' : this.auth.current()?.name ?? '',
          village: '',
          vehicle: this.auth.portfolio() ? 'سيارة زرقاء تجريبية' : '',
          services: [],
          payments: [],
          document: false,
        };
  }

  protected allowed(status?: DriverStatus): boolean {
    return (
      !status ||
      ['needs-info', 'rejected'].includes(status) ||
      (status === 'approved' && this.editing() && this.drivers.current()?.changeRequest?.status !== 'pending')
    );
  }

  protected edit(): void {
    this.form = this.load();
    this.editing.set(true);
    this.feedback.set('');
  }

  protected chooseService(kind: ServiceKind): void {
    this.form.services = this.form.services.includes(kind)
      ? this.form.services.filter((item) => item !== kind)
      : [...this.form.services, kind];
  }

  protected choosePayment(kind: Payment): void {
    this.form.payments = this.form.payments.includes(kind)
      ? this.form.payments.filter((item) => item !== kind)
      : [...this.form.payments, kind];
  }

  protected busy = signal(false);
  protected async save() {
    if (this.busy()) return;
    if(!this.auth.demo && (!this.form.services.length||!this.form.payments.length)){
      this.feedback.set('اختار خدمة وطريقة دفع على الأقل.');return;
    }
    this.busy.set(true);
    let saved = false;
    try {
      if (this.auth.demo) saved = this.drivers.saveApplication(this.form);
      else {
        await this.auth.account('driver/apply', {...this.form,walletPhone:this.form.payments.includes('wallet')?this.form.walletPhone?.trim()||undefined:undefined});
        saved = true;
      }
    } catch (e) {
      this.feedback.set(message(e));
      return;
    } finally {
      this.busy.set(false);
    }
    if (saved) this.editing.set(false);
    this.feedback.set(
      saved
        ? this.drivers.approved()
          ? 'تعديل البيانات اتبعت للمراجعة. البيانات المعتمدة لسه سارية.'
          : 'طلب الانضمام اتحفظ للمراجعة.'
        : 'كمّل البيانات، واختار خدمة وطريقة دفع وأرفق المستند التجريبي.',
    );
  }
}
