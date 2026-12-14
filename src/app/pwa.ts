import { DevicePush } from './device-push';
import { Component, HostListener, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { AccountService } from './account.service';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}
@Component({
  selector: 'wasla-pwa',
  template: `
    @if (!router.url.startsWith('/shared')) {
      @if (!online()) {
        <p class="feedback container" role="status">
          الاتصال مقطوع. بيانات الطلبات مش هتتحدّث لحد رجوع الإنترنت.
        </p>
      } @else if (update()) {
        <p class="feedback container" role="status">
          في إصدار جديد. احفظ شغلك قبل التحديث.
          <button class="text-link" (click)="reload()">تحديث وصلة</button>
        </p>
      } @else if (ios && !installed && router.url==='/account'){
        <p class="container feedback">للتثبيت على iPhone أو iPad افتح وصلة في Safari ثم مشاركة ← إضافة إلى الشاشة الرئيسية.</p>
      } @else if (prompt()) {
        <p class="container"><button class="text-link" (click)="install()">تثبيت وصلة على الجهاز</button></p>
      }
    }
  `,
})
export class Pwa {
  protected ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  protected installed=matchMedia('(display-mode: standalone)').matches;
  protected router = inject(Router);
  private auth = inject(AccountService);
  protected online = signal(navigator.onLine);
  protected update = signal(false);
  protected prompt = signal<InstallPrompt | null>(null);
  private sw = inject(SwUpdate);
  constructor() {
    inject(DevicePush);
    if (this.sw.isEnabled) {
      this.sw.versionUpdates.subscribe((e) => {
        if (e.type === 'VERSION_READY') this.update.set(true);
      });
      this.sw.unrecoverable.subscribe(() => this.update.set(true));
    }
  }
  @HostListener('window:beforeinstallprompt', ['$event']) capture(event: Event) {
    event.preventDefault();
    this.prompt.set(event as InstallPrompt);
  }
  @HostListener('window:appinstalled') done() {
    this.prompt.set(null);
  }
  @HostListener('window:offline') lost() {
    this.online.set(false);
  }
  @HostListener('window:online') back() {
    this.online.set(true);
    if (!this.auth.demo) void this.auth.restore();
    if (this.sw.isEnabled) void this.sw.checkForUpdate().catch(() => {});
  }
  protected install() {
    void this.prompt()?.prompt();
    this.done();
  }
  protected reload() {
    location.reload();
  }
}
