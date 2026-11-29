import fs from 'node:fs';
import path from 'node:path';
import type {
  BusinessSettings,
  MenuItem,
  Order,
  RestaurantTable,
} from '../src/types.ts';

export interface AuthCredentials {
  claimed: boolean;
  ownerPinHash: string | null;
  kitchenPinHash: string | null;
}

export interface DatabaseState {
  settings: BusinessSettings;
  menu: MenuItem[];
  tables: RestaurantTable[];
  orders: Order[];
  orderSeq: number;
  auth: AuthCredentials;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'restaurant-db.json');

const DEFAULT_SETTINGS: BusinessSettings = {
  restaurantName: 'Spice & Ember Kitchen',
  tagline: 'Freshly prepared to order · Scan, Order & Pay at your table',
  address: '14 Market Lane, Indiranagar, Bengaluru',
  phone: '+91 98765 43210',
  gstNumber: '29ABCDE1234F1Z5',
  taxRatePercent: 5,
  currencySymbol: '₹',
  upiId: 'spiceember@okaxis',
  upiPayeeName: 'Spice & Ember Kitchen',
  paymentMethods: {
    upi: true,
    cash: true,
    card: true,
  },
  receiptFooter: 'Thank you for dining with us! Visit again.',
  printerPaperWidth: '58mm',
  autoPrintOnKitchenReceive: true,
};

const DEFAULT_TABLES: RestaurantTable[] = [
  { id: 'tbl-1', code: 'T1', label: 'Table 1', seats: 4, active: true },
  { id: 'tbl-2', code: 'T2', label: 'Table 2', seats: 4, active: true },
  { id: 'tbl-3', code: 'T3', label: 'Table 3', seats: 2, active: true },
  { id: 'tbl-4', code: 'T4', label: 'Table 4', seats: 6, active: true },
  { id: 'tbl-5', code: 'T5', label: 'Table 5', seats: 4, active: true },
  { id: 'tbl-6', code: 'T6', label: 'Table 6', seats: 2, active: true },
];

const DEFAULT_MENU: MenuItem[] = [
  {
    id: 'item-1',
    name: 'Smoky Paneer Tikka Platter',
    category: 'Starters',
    price: 260,
    description: 'Char-grilled cottage cheese skewers marinated in spiced yogurt with mint chutney and pickled onions.',
    isVeg: true,
    available: true,
    imageUrl: '/src/assets/images/dish_paneer_tikka_1795939388173.jpg',
    prepTimeMins: 14,
  },
  {
    id: 'item-2',
    name: 'Crispy Veg Spring Rolls',
    category: 'Starters',
    price: 180,
    description: 'Golden-fried pastry rolls stuffed with wok-tossed vegetables and served with sweet chili dip.',
    isVeg: true,
    available: true,
    prepTimeMins: 10,
  },
  {
    id: 'item-3',
    name: 'Paneer Butter Masala & Garlic Naan',
    category: 'Main Course',
    price: 340,
    description: 'Velvety tomato-cashew gravy with soft paneer cubes, served alongside two blistered butter garlic naans.',
    isVeg: true,
    available: true,
    imageUrl: '/src/assets/images/dish_butter_masala_1795939388971.jpg',
    prepTimeMins: 18,
  },
  {
    id: 'item-4',
    name: 'Saffron Handi Veg Dum Biryani',
    category: 'Main Course',
    price: 310,
    description: 'Aged basmati rice slow-cooked in a clay handi with saffron, caramelized onions, cashews, and cool raita.',
    isVeg: true,
    available: true,
    imageUrl: '/src/assets/images/dish_dum_biryani_1795939388958.jpg',
    prepTimeMins: 16,
  },
  {
    id: 'item-5',
    name: 'Wood-Fired Margherita Pizza',
    category: 'Pizzas & Cafe',
    price: 360,
    description: 'Hand-stretched sourdough crust with San Marzano tomato sauce, fresh buffalo mozzarella, and basil.',
    isVeg: true,
    available: true,
    imageUrl: '/src/assets/images/dish_woodfired_pizza_1795939389070.jpg',
    prepTimeMins: 15,
  },
  {
    id: 'item-6',
    name: 'Butter Chicken Kulcha Bowl',
    category: 'Main Course',
    price: 380,
    description: 'Tandoori pulled chicken simmered in spiced makhani sauce with flaky stuffed kulcha.',
    isVeg: false,
    available: true,
    prepTimeMins: 18,
  },
  {
    id: 'item-7',
    name: 'Cafe Iced Cold Coffee',
    category: 'Beverages',
    price: 150,
    description: 'Double-shot espresso blended with chilled milk, dark chocolate drizzle, and crema foam.',
    isVeg: true,
    available: true,
    imageUrl: '/src/assets/images/dish_cold_coffee_1795939390189.jpg',
    prepTimeMins: 5,
  },
  {
    id: 'item-8',
    name: 'Kulhad Masala Chai',
    category: 'Beverages',
    price: 60,
    description: 'Freshly brewed Assam tea infused with crushed cardamom, ginger, and cinnamon.',
    isVeg: true,
    available: true,
    prepTimeMins: 5,
  },
  {
    id: 'item-9',
    name: 'Warm Chocolate Brownie',
    category: 'Desserts',
    price: 160,
    description: 'Fudgy dark chocolate walnut brownie served warm with vanilla bean scoop.',
    isVeg: true,
    available: true,
    prepTimeMins: 7,
  },
];

function createInitialState(): DatabaseState {
  return {
    settings: structuredClone(DEFAULT_SETTINGS),
    menu: structuredClone(DEFAULT_MENU),
    tables: structuredClone(DEFAULT_TABLES),
    orders: [],
    orderSeq: 100,
    auth: {
      claimed: false,
      ownerPinHash: null,
      kitchenPinHash: null,
    },
  };
}

class RestaurantStore {
  private state: DatabaseState;

  constructor() {
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): DatabaseState {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(DB_PATH)) {
        const raw = fs.readFileSync(DB_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DatabaseState>;
        const base = createInitialState();
        return {
          settings: { ...base.settings, ...(parsed.settings ?? {}) },
          menu: Array.isArray(parsed.menu) ? parsed.menu : base.menu,
          tables: Array.isArray(parsed.tables) ? parsed.tables : base.tables,
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          orderSeq: typeof parsed.orderSeq === 'number' ? parsed.orderSeq : base.orderSeq,
          auth: { ...base.auth, ...(parsed.auth ?? {}) },
        };
      }
    } catch (err) {
      console.error('Failed to read database file, starting fresh:', err);
    }
    const fresh = createInitialState();
    this.persist(fresh);
    return fresh;
  }

  private persist(target: DatabaseState = this.state): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpPath = `${DB_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(target, null, 2), 'utf8');
      fs.renameSync(tmpPath, DB_PATH);
    } catch (err) {
      console.error('Failed to persist database:', err);
    }
  }

  getState(): DatabaseState {
    return this.state;
  }

  save(): void {
    this.persist(this.state);
  }
}

export const store = new RestaurantStore();
