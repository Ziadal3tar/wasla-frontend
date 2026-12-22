import { computed, inject, Injectable, signal } from '@angular/core';
import { AccountService, message } from './account.service';
import { persist } from './demo';
import { DriverService } from './driver.service';
import { Address, DriverId } from './order.model';

export type SavedAddress = Address & { id: string; label: string };
export type Ticket = {
  id: string; order?: number; subject: string; description: string; time: number; source?: 'driver';
  priority?: 'normal' | 'urgent'; kind?: 'complaint' | 'incident'; evidence?: boolean;
  status?: 'open' | 'reviewing' | 'closed'; decision?: string; reviewedAt?: number; finding?: 'none' | 'confirmed';
};
type CustomerData = { addresses: SavedAddress[]; favorites: DriverId[]; tickets: Ticket[] };
const EMPTY: CustomerData = { addresses: [], favorites: [], tickets: [] };
const DEMO_DATA: CustomerData = {
  ...EMPTY,
  addresses: [{ id: 'home', label: 'البيت', village: 'المعادي', landmark: 'جنب محطة المترو' }],
  favorites: ['ahmed'],
};

@Injectable({ providedIn: 'root' })
export class CustomerService {
  private readonly auth = inject(AccountService);
  private readonly drivers = inject(DriverService);
  private readonly records = persist<Record<string, CustomerData>>('customer-data', { '01000000000': DEMO_DATA });
  private readonly data = computed(() => this.records.value()[this.auth.current()?.phone ?? ''] ?? EMPTY);
  private readonly book=signal<{owner:string;rows:SavedAddress[]}|null>(null);
  readonly addressError=signal('');
  readonly addresses=computed(()=>this.auth.demo ? this.data().addresses :
    this.book()?.owner===this.auth.remote()?.id ? this.book()?.rows??[] : []);
  async loadAddresses(){
    if(this.auth.demo)return true;
    this.addressError.set('');
    this.book.set(null);
    const owner=this.auth.remote()?.id;
    if(owner&&!this.auth.admin()){
      try{const rows=await this.auth.call<SavedAddress[]>('addresses');
        if(this.auth.remote()?.id===owner)this.book.set({owner,rows});
      }catch(e){this.addressError.set(message(e))}
    }
    return true;
  }
  readonly favorites = computed(() => this.drivers.directory().filter(driver => this.data().favorites.includes(driver.id) && driver.phone !== this.auth.current()?.phone));
  readonly tickets = computed(() => this.data().tickets);
  readonly adminTickets = computed(() => this.auth.admin() ? Object.entries(this.records.value()).flatMap(([phone, data]) =>
    data.tickets.map(ticket => ({ ...ticket, phone }))) : []);

  private save(data: CustomerData): void {
    const phone = this.auth.current()?.phone;
    if (phone) this.records.set({ ...this.records.value(), [phone]: data });
  }

  async saveAddress(address: Omit<SavedAddress,'id'>, id?:string) {
    if(!this.auth.demo){
      const {label,street,villageId,landmark,notes,village}=address;
      await this.auth.call(id?'addresses/'+id:'addresses',{label,street:street||undefined,villageId,landmark:landmark||undefined,notes,village:villageId?undefined:village});
      await this.loadAddresses();
      return;
    }
    id??=crypto.randomUUID();
    const addresses = this.addresses();
    const entry = { ...address, id };
    this.save({ ...this.data(), addresses: addresses.some(item => item.id === id)
      ? addresses.map(item => item.id === id ? entry : item) : [...addresses, entry] });
  }

  async removeAddress(id: string) {
    if(!this.auth.demo){
      await this.auth.call('addresses/'+id+'/remove',{});
      await this.loadAddresses();
      return;
    }
    this.save({ ...this.data(), addresses: this.addresses().filter(address => address.id !== id) });
  }

  isFavorite(driver: DriverId): boolean { return this.data().favorites.includes(driver); }
  toggleFavorite(driver: DriverId): void {
    const favorites = this.data().favorites;
    this.save({ ...this.data(), favorites: favorites.includes(driver)
      ? favorites.filter(id => id !== driver) : [...favorites, driver] });
  }

  addTicket(subject: string, description: string, order?: number, source?: 'driver', urgent = false, evidence = false): string | null {
    if (!subject.trim() || !description.trim()) return null;
    const id = crypto.randomUUID().slice(0, 8).toUpperCase();
    const ticket: Ticket = {
      id, order, subject: subject.trim(), description: description.trim(), time: Date.now(), source,
      priority: urgent ? 'urgent' : 'normal', kind: urgent ? 'incident' : 'complaint', evidence, status: 'open',
    };
    this.save({ ...this.data(), tickets: [ticket, ...this.tickets()] });
    return id;
  }

  reviewTicket(id: string, status: 'reviewing' | 'closed', decision: string, finding: 'none' | 'confirmed'): boolean {
    const match = this.adminTickets().find(item => item.id === id);
    if (!match || match.status === 'closed' || match.status === status || !decision.trim()) return false;
    const records = this.records.value();
    const owner = records[match.phone];
    this.records.set({ ...records, [match.phone]: { ...owner, tickets: owner.tickets.map(ticket =>
      ticket.id === id ? { ...ticket, status, decision: decision.trim(), reviewedAt: Date.now(), finding } : ticket) } });
    return true;
  }
}

