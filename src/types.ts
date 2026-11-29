export type AppRole = 'landing' | 'customer' | 'owner' | 'kitchen';

export type OrderStatus =
  | 'pending_owner'
  | 'sent_to_kitchen'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'cancelled';

export type PaymentStatus = 'unpaid' | 'paid';

export type PaymentMethod = 'upi' | 'cash' | 'card' | null;

export interface BusinessSettings {
  restaurantName: string;
  tagline: string;
  address: string;
  phone: string;
  gstNumber: string;
  taxRatePercent: number;
  currencySymbol: string;
  upiId: string;
  upiPayeeName: string;
  paymentMethods: {
    upi: boolean;
    cash: boolean;
    card: boolean;
  };
  receiptFooter: string;
  printerPaperWidth: '58mm' | '80mm';
  autoPrintOnKitchenReceive: boolean;
}

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  price: number;
  description: string;
  isVeg: boolean;
  available: boolean;
  imageUrl?: string;
  prepTimeMins: number;
}

export interface RestaurantTable {
  id: string;
  code: string;
  label: string;
  seats: number;
  active: boolean;
}

export interface OrderItem {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  isVeg: boolean;
  note?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  tableCode: string;
  tableLabel: string;
  customerName: string;
  customerNote: string;
  items: OrderItem[];
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  createdAt: string;
  updatedAt: string;
  sentToKitchenAt?: string;
  paidAt?: string;
  kotPrintedCount: number;
}

export interface AuthStatus {
  claimed: boolean;
  envOwnerConfigured: boolean;
  envKitchenConfigured: boolean;
  hasKitchenPin: boolean;
}

export interface AuthSession {
  role: 'owner' | 'kitchen';
  token: string;
}

export type WsEvent =
  | { type: 'sync:init'; payload: { settings: BusinessSettings; menu: MenuItem[]; tables?: RestaurantTable[]; orders: Order[] } }
  | { type: 'order:created'; payload: Order }
  | { type: 'order:updated'; payload: Order }
  | { type: 'menu:updated'; payload: MenuItem[] }
  | { type: 'settings:updated'; payload: BusinessSettings }
  | { type: 'tables:updated'; payload: RestaurantTable[] };
