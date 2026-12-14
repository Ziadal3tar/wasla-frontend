import { inject, Injectable } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AccountService } from './account.service';
import { CustomerService, Ticket } from './customer.service';
import { DriverStatus } from './driver.model';
import { DriverService } from './driver.service';
import { Message } from './order.model';
import { OrdersService } from './orders.service';
import { PlatformService } from './platform.service';

@Injectable({ providedIn: 'root' })
export class AdminService {
  readonly accounts = inject(AccountService);
  readonly drivers = inject(DriverService);
  readonly orders = inject(OrdersService);
  readonly support = inject(CustomerService);
  readonly platform = inject(PlatformService);

  verify(phone: string, status: 'verified' | 'needs-info' | 'rejected', reason: string): boolean {
    if (!this.accounts.reviewVerification(phone, status, reason)) return false;
    const label = { verified: 'موثّق', 'needs-info': 'مطلوب استكمال', rejected: 'مرفوض' }[status];
    this.platform.writeAudit('مراجعة توثيق عميل', phone, reason, 'قيد المراجعة ← ' + label);
    this.orders.adminNotice(phone, 'قرار التوثيق: ' + label, '/verification');
    return true;
  }

  reviewDriver(id: string, status: DriverStatus, reason: string): boolean {
    const previous = this.drivers.get(id);
    if (!previous || !this.drivers.adminReview(id, status, reason)) return false;
    this.platform.writeAudit('مراجعة صلاحية سائق', id, reason, previous.status + ' ← ' + status);
    this.orders.adminNotice(previous.phone, 'اتحدّثت حالة القيادة. راجع نتيجة المراجعة.', '/drive/join');
    return true;
  }

  changeDriver(id: string, status: 'approved' | 'rejected' | 'needs-info', reason: string): boolean {
    const previous = this.drivers.get(id);
    if (!previous || !this.drivers.reviewChange(id, status, reason)) return false;
    const data = previous.changeRequest?.data;
    this.platform.writeAudit('مراجعة تعديل أهلية سائق', id, reason, 'قيد المراجعة ← ' + status + (data && status === 'approved'
      ? ' · القرية ' + previous.village + ' ← ' + data.village + ' · الخدمات ' + previous.services.join('/') + ' ← ' + data.services.join('/') +
        ' · المركبة ' + (previous.vehicle === data.vehicle ? 'كما هي' : 'محدّثة') : ''));
    this.orders.adminNotice(previous.phone, 'صدر قرار بخصوص تعديل بيانات السائق.', '/drive/join');
    return true;
  }

  settlement(id: string, approved: boolean, reason: string): string {
    const entry = this.drivers.adminSettlements().find(item => item.id === id);
    if (!entry) return 'التسوية غير موجودة.';
    const debt = this.orders.balanceFor(entry.driver).debt;
    const error = this.drivers.adminSettlement(id, approved, debt, reason);
    if (!error) {
      this.platform.writeAudit('مراجعة تسوية', id, reason, approved ? 'اعتماد · خصم ' + entry.amount + ' قرش' : 'رفض · الدين كما هو');
      const driver = this.drivers.get(entry.driver);
      if (driver) this.orders.adminNotice(driver.phone, 'صدر قرار التسوية ' + id, '/drive/finance', true);
    }
    return error;
  }

  correct(driver: string, original: string, amount: number, reason: string): boolean {
    if (!this.accounts.admin()) return false;
    const balance = this.orders.balanceFor(driver);
    const order = balance.entries.find(item => 'C-' + item.id === original);
    const payment = this.drivers.adminSettlements().find(item => item.driver === driver && item.id === original && item.status === 'approved');
    if (!order && !payment) return false;
    if (!this.drivers.addCorrection({ driver, original, amount, reason: reason.trim(), order: order?.id }, balance.debt)) return false;
    this.platform.writeAudit('قيد تصحيح مالي', original, reason, 'تغيير الدين ' + amount + ' قرش بقيد مستقل');
    return true;
  }

  intervene(id: number, action: 'note' | 'cancel', reason: string): boolean {
    if (!this.orders.adminIntervene(id, action, reason)) return false;
    this.platform.writeAudit('تدخل إداري في طلب', String(id), reason, action === 'cancel' ? 'إلغاء الطلب' : 'إضافة ملاحظة في التاريخ');
    return true;
  }

  reviewTicket(id: string, status: 'reviewing' | 'closed', reason: string, confirmed: boolean): boolean {
    const ticket = this.support.adminTickets().find(item => item.id === id);
    if (!ticket || !this.support.reviewTicket(id, status, reason, status === 'closed' && confirmed ? 'confirmed' : 'none')) return false;
    this.platform.writeAudit('مراجعة بلاغ أو شكوى', id, reason, status === 'reviewing' ? 'قيد المراجعة' : confirmed ? 'إغلاق مع إثبات مخالفة' : 'إغلاق دون إثبات مخالفة');
    this.orders.adminNotice(ticket.phone, 'تحديث في البلاغ أو الشكوى ' + id,
      (ticket.source === 'driver' ? '/drive/support' : '/support') + '#ticket-' + id, ticket.source === 'driver');
    return true;
  }

  inspectChat(ticket: Ticket, reason: string): Message[] | null {
    const scoped = this.support.adminTickets().find(item => item.id === ticket.id);
    if (!scoped?.order || !reason.trim()) return null;
    const order = this.orders.adminOrders().find(item => item.id === scoped.order);
    if (!order) return null;
    this.platform.writeAudit('اطلاع على محادثة مرتبطة بشكوى', scoped.id, reason, 'طلب ' + order.id + ' · سجل وصول فقط');
    return order.messages;
  }

  sanction(ticketId: string, kind: 'warning' | 'suspension', reason: string): boolean {
    const ticket = this.support.adminTickets().find(item => item.id === ticketId);
    const order = this.orders.adminOrders().find(item => item.id === ticket?.order);
    if (ticket?.status !== 'closed' || ticket.finding !== 'confirmed' || !order?.accepted ||
        !this.drivers.addViolation(order.accepted.driver, kind, reason, ticket.id, order.id)) return false;
    this.platform.writeAudit('إجراء على مخالفة مثبتة', ticket.id, reason, kind === 'warning' ? 'تنبيه للسائق' : 'إيقاف القيادة');
    const driver = this.drivers.get(order.accepted.driver);
    if (driver) this.orders.adminNotice(driver.phone, 'صدر إجراء على مخالفة مرتبطة بطلب.', '/drive/violations', true);
    return true;
  }

  appeal(driver: string, id: string, accept: boolean, reason: string): boolean {
    if (!this.drivers.reviewAppeal(driver, id, accept, reason)) return false;
    this.platform.writeAudit('مراجعة اعتراض', id, reason, accept ? 'قبول ورفع العقوبة المرتبطة' : 'رفض الاعتراض');
    const profile = this.drivers.get(driver);
    if (profile) this.orders.adminNotice(profile.phone, 'صدر قرار الاعتراض ' + id, '/drive/violations', true);
    return true;
  }
}

