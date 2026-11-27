// Контракт данных между API и клиентом.
import { msg } from './i18n/index.ts';

export type Role = 'owner' | 'staff';
export type TableShape = 'round' | 'square' | 'rect';
export type BookingStatus =
  | 'pending_payment'
  | 'confirmed'
  | 'completed'
  | 'no_show'
  | 'cancelled'
  | 'expired';
export type BookingSource = 'online' | 'admin';
export type SubscriptionState = 'trial' | 'active' | 'expired';

export interface Subscription {
  state: SubscriptionState;
  trialEndsAt: string;
  paidUntil: string | null;
  /** Сколько полных дней осталось до конца пробного или оплаченного периода. */
  daysLeft: number;
}

export interface RestaurantSettings {
  name: string;
  slug: string;
  description: string;
  address: string;
  phone: string;
  currency: string;
  timezone: string;
  openTime: string;
  closeTime: string;
  /** 0 — понедельник … 6 — воскресенье */
  closedWeekdays: number[];
  slotMinutes: number;
  bookingMinutes: number;
  depositPerGuest: number;
  bookingWindowDays: number;
  minLeadMinutes: number;
  maxGuests: number;
  acceptingBookings: boolean;
}

export interface DiningTable {
  id: number;
  label: string;
  seatsMin: number;
  seatsMax: number;
  zone: string;
  shape: TableShape;
  x: number;
  y: number;
  active: boolean;
}

export interface MenuCategory {
  id: number;
  name: string;
  sort: number;
}

export interface Dish {
  id: number;
  categoryId: number | null;
  name: string;
  description: string;
  price: number;
  imageUrl: string | null;
  available: boolean;
  sort: number;
}

export interface PublicRestaurant {
  settings: Omit<RestaurantSettings, 'acceptingBookings'>;
  bookable: boolean;
  /** Почему бронь недоступна, если bookable=false. */
  unavailableReason: 'paused' | 'subscription' | null;
  today: string;
  tables: DiningTable[];
  categories: MenuCategory[];
  dishes: Dish[];
}

export interface Slot {
  time: string;
  startMin: number;
  freeTableIds: number[];
}

export interface Availability {
  date: string;
  guests: number;
  closed: boolean;
  slots: Slot[];
}

export interface BookingItem {
  dishId: number | null;
  name: string;
  price: number;
  qty: number;
}

export interface PaymentRecord {
  id: number;
  amount: number;
  status: 'succeeded' | 'failed';
  provider: string;
  cardBrand: string | null;
  cardLast4: string | null;
  failureReason: string | null;
  createdAt: string;
}

export interface Booking {
  id: number;
  code: string;
  date: string;
  startTime: string;
  endTime: string;
  guests: number;
  tableId: number | null;
  tableLabel: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  comment: string;
  status: BookingStatus;
  source: BookingSource;
  itemsTotal: number;
  depositTotal: number;
  total: number;
  holdExpiresAt: string | null;
  createdAt: string;
  items: BookingItem[];
}

export interface AdminBooking extends Booking {
  payments: PaymentRecord[];
}

/** То, что видит гость по своей ссылке. */
export interface GuestBooking extends Booking {
  restaurant: { name: string; slug: string; address: string; phone: string; currency: string };
  paymentEnabled: boolean;
}

export interface SessionUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  restaurant: { id: number; name: string; slug: string; currency: string };
  subscription: Subscription;
}

export interface DashboardStats {
  today: string;
  todayBookings: number;
  todayGuests: number;
  upcomingBookings: number;
  pendingPayment: number;
  revenue: number;
  noShowRate: number | null;
  days: { date: string; bookings: number; guests: number; revenue: number }[];
  nextBookings: Booking[];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
}

/** Исходные строки статусов; на клиенте переводятся через t(). */
export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pending_payment: msg('Ждёт оплаты'),
  confirmed: msg('Подтверждена'),
  completed: msg('Состоялась'),
  no_show: msg('Гость не пришёл'),
  cancelled: msg('Отменена'),
  expired: msg('Не оплачена'),
};

/** Разрешённые переходы статусов из админ-панели. */
export const ADMIN_STATUS_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  pending_payment: ['cancelled'],
  confirmed: ['completed', 'no_show', 'cancelled'],
  completed: [],
  no_show: [],
  cancelled: [],
  expired: [],
};
