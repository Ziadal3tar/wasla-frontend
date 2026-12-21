import {TrustSettings} from './trust';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { message } from './account.service';
import { AdminFrame } from './admin-frame';
import { dateTime } from './demo';
import { SERVICES, SERVICE_OPTIONS } from './order.model';
import { CONTENT_FIELDS, PlatformService, POLICY_FIELDS, Village } from './platform.service';

const CONTROLS = {
  areas: ['القرى ونطاق الخدمة', 'فعّل القرى والمناطق وحدد المسارات المسموح بها للطلبات الجديدة.'],
  settings: ['إعدادات التشغيل', 'اضبط القيم المشتركة للطلبات والأهلية. المبالغ المالية الداخلية بالقروش.'],
  content: ['المحتوى وشارات الثقة', 'راجع المعاينة قبل نشر النصوص لمستخدمي وصلة.'],
} as const;

@Component({
  selector: 'wasla-admin-control',
  imports: [TrustSettings,FormsModule, AdminFrame],
  templateUrl: './admin-control.html',
})
export class AdminControl {
  protected readonly platform = inject(PlatformService);
  protected readonly mode = inject(ActivatedRoute).snapshot.data['mode'] as keyof typeof CONTROLS;
  protected readonly title = this.mode==='content'&&!this.platform.demo?['محتوى المساعدة','راجع النص قبل نشره. شارات الثقة تُضبط من إعدادات التشغيل.']:CONTROLS[this.mode];
  protected readonly services = SERVICES;
  protected readonly kinds = SERVICE_OPTIONS;
  protected readonly fields = POLICY_FIELDS;
  protected readonly contentFields = CONTENT_FIELDS;
  protected readonly date = dateTime;
  protected readonly feedback = signal<{ text: string; error: boolean } | null>(null);
  protected village: Village = this.emptyVillage();
  protected zone = '';
  protected from = '';
  protected to = '';
  protected enabled = true;
  protected reason = '';
  protected rules = structuredClone(this.platform.policy());
  protected content = structuredClone(this.platform.content());
  protected readonly preview = signal<typeof this.content | null>(null);

  private emptyVillage(): Village {
    return { id: '', name: '', area: '', enabled: true, restricted: true };
  }

  private notify(success: boolean, message: string, failure: string): void {
    this.feedback.set({ text: success ? message : failure, error: !success });
    if (success) this.reason = '';
    requestAnimationFrame(() => document.querySelector('.detail-feedback')?.scrollIntoView({block: 'nearest'}));
  }

  protected editVillage(item: Village): void {
    this.village = { ...item };
    requestAnimationFrame(() => document.getElementById('village-name')?.focus());
  }

  protected resetVillage(): void {
    this.village = this.emptyVillage();
  }

  protected readonly busy = signal(false);
  private async save(
    kind: 'village' | 'region' | 'route' | 'policy',
    data: unknown,
    local: () => boolean,
    success: string,
  ) {
    if (this.busy()) return false;
    if (!this.reason.trim()) {
      this.notify(false, '', 'اكتب سبب التعديل قبل الحفظ.');
      document.querySelector<HTMLInputElement>('input[name="reason"]')?.focus();
      return false;
    }
    this.busy.set(true);
    try {
      const ok = this.platform.demo ? local() : await this.platform.configure(kind, data, this.reason);
      this.notify(ok, success, 'راجع البيانات وسبب التعديل وحالة التكرار.');
      return ok;
    } catch (e) {
      this.notify(false, '', message(e));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  protected async saveVillage() {
    const entry = { ...this.village, id: this.village.id || crypto.randomUUID() };
    const saved = await this.save(
      'village',
      entry,
      () => this.platform.saveVillage(entry, this.reason),
      'إعداد القرية اتحفظ.',
    );
    if (saved) this.resetVillage();
  }

  protected setRegion(area: string, enabled: boolean): void {
    void this.save(
      'region',
      { area, enabled },
      () => this.platform.setRegion(area, enabled, this.reason),
      'حالة المنطقة اتحدّثت.',
    );
  }

  protected saveRoute(from = this.from, to = this.to, enabled = this.enabled): void {
    void this.save(
      'route',
      { from, to, enabled },
      () => this.platform.saveRoute({ from, to, enabled }, this.reason),
      'حالة المسار اتحدّثت للطلبات الجديدة.',
    );
  }

  protected name(id: string): string {
    return this.platform.villages().find((item) => item.id === id)?.name ?? id;
  }

  protected async savePolicy() {
    const saved = await this.save(
      'policy',
      this.rules,
      () => this.platform.savePolicy(this.rules, this.reason),
      'إعدادات التشغيل اتحفظت. العمولات المثبتة للطلبات القديمة كما هي.',
    );
    if (saved) this.rules = structuredClone(this.platform.policy());
  }

  protected version=signal<number|null>(null);
  constructor(){
    if(this.mode==='content'&&!this.platform.demo)void this.loadContent();
  }
  protected async loadContent(){
    this.busy.set(true);
    this.feedback.set(null);
    try{
      const page=await this.platform.readHelp();
      Object.assign(this.content,page.content);
      this.preview.set(null);
      this.version.set(page.version);
    }catch(e){this.notify(false,'',message(e))}
    finally{this.busy.set(false)}
  }
  protected previewContent(): void {
    this.preview.set(structuredClone(this.content));
  }

  protected async saveContent(){
    const preview = this.preview();
    if (!this.platform.demo){
      const version=this.version();
      if(this.busy()||!preview||version===null)return;
      if(!this.reason.trim()){this.notify(false,'','اكتب سبب النشر.');return}
      this.busy.set(true);
      try{
        const saved=await this.platform.publishHelp(version,preview,this.reason);
        this.version.set(saved.version);
        this.preview.set(null);
        Object.assign(this.content,saved.content);
        this.notify(true,'تم نشر المحتوى.','');
      }catch(e){this.notify(false,'',message(e))}
      finally{this.busy.set(false)}
      return;
    }
    const saved = !!preview && this.platform.saveContent(preview, this.reason);
    this.notify(
      saved,
      'المحتوى اتنشر محليًا.',
      'اكتب سبب النشر وراجع إن المحتوى والمعايير كاملة وفيها تغيير.',
    );
    if (saved) this.preview.set(null);
  }
}
