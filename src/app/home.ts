import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideClipboardList, LucideDynamicIcon, LucideLocateFixed, LucideMapPin,
  LucideMessageSquareCheck, LucidePackage,
} from '@lucide/angular';
import { PlatformService } from './platform.service';
import { SERVICES, SERVICE_OPTIONS } from './order.model';

@Component({
  selector: 'wasla-home',
  imports: [RouterLink, LucideDynamicIcon],
  templateUrl: './home.html',
})
export class HomePage {
  protected readonly services = SERVICES;
  protected readonly platform = inject(PlatformService);
  protected readonly options = computed(() => SERVICE_OPTIONS.filter(kind => this.platform.policy().enabled[kind]));
  protected readonly clipboard = LucideClipboardList;
  protected readonly mapPin = LucideMapPin;
  protected readonly packageIcon = LucidePackage;
  protected readonly steps = [
    { icon: LucideClipboardList, title: 'اختار الخدمة', text: 'حدّد نوع الطلب والمكان اللي تبدأ منه والوجهة.' },
    { icon: LucideMessageSquareCheck, title: 'استقبل عرض السواق ووافق عليه', text: 'راجع السعر ووقت الوصول قبل ما تقبل العرض.' },
    { icon: LucideLocateFixed, title: 'تابع طلبك لحد ما يخلص', text: 'شوف آخر تحديث لطلبك في', link: 'طلباتي' },
  ];
}

