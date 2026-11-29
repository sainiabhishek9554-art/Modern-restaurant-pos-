import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  BusinessSettings,
  MenuItem,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  RestaurantTable,
} from './src/types.ts';
import { store } from './server/store.ts';
import {
  constantTimeStringCompare,
  hashPin,
  signToken,
  verifyPinHash,
  verifyToken,
  type StaffRole,
  type TokenPayload,
} from './server/auth.ts';

interface AuthenticatedRequest extends Request {
  staff?: TokenPayload;
}

interface WsClientMeta {
  ws: WebSocket;
  role: 'customer' | 'owner' | 'kitchen';
  tableCode?: string;
}

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '1mb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const wsClients = new Set<WsClientMeta>();

function sanitizeText(val: unknown, maxLen = 120): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeImageUrl(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 500);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function getEnvOwnerPin(): string {
  return (process.env.OWNER_PIN || '').trim();
}

function getEnvKitchenPin(): string {
  return (process.env.KITCHEN_PIN || '').trim();
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

function requireRole(allowed: StaffRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const token = extractBearer(req);
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Authentication required. Please sign in with your PIN.' });
      return;
    }
    if (!allowed.includes(payload.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action.' });
      return;
    }
    req.staff = payload;
    next();
  };
}

function broadcastEvent(
  eventType: string,
  payload: unknown,
  targets: { owner?: boolean; kitchen?: boolean; allCustomers?: boolean; tableCode?: string }
) {
  const message = JSON.stringify({ type: eventType, payload });
  for (const client of wsClients) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;
    if (client.role === 'owner' && targets.owner) {
      client.ws.send(message);
    } else if (client.role === 'kitchen' && targets.kitchen) {
      client.ws.send(message);
    } else if (client.role === 'customer') {
      if (targets.allCustomers) {
        client.ws.send(message);
      } else if (targets.tableCode && client.tableCode === targets.tableCode) {
        client.ws.send(message);
      }
    }
  }
}

wss.on('connection', (ws, req) => {
  try {
    const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const roleParam = url.searchParams.get('role');
    const tableCode = sanitizeText(url.searchParams.get('table'), 24).toUpperCase();
    const token = url.searchParams.get('token');

    let clientMeta: WsClientMeta | null = null;

    if (roleParam === 'owner' || roleParam === 'kitchen') {
      const verified = verifyToken(token);
      if (!verified || (roleParam === 'owner' && verified.role !== 'owner')) {
        ws.close(4001, 'Unauthorized');
        return;
      }
      clientMeta = { ws, role: roleParam };
    } else {
      clientMeta = { ws, role: 'customer', tableCode: tableCode || 'T1' };
    }

    wsClients.add(clientMeta);

    ws.on('close', () => {
      if (clientMeta) wsClients.delete(clientMeta);
    });

    ws.on('error', () => {
      if (clientMeta) wsClients.delete(clientMeta);
    });
  } catch {
    ws.close();
  }
});

// --- Health ---
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// --- Auth Routes ---
app.get('/api/auth/status', (_req, res) => {
  const state = store.getState();
  const envOwner = getEnvOwnerPin();
  const envKitchen = getEnvKitchenPin();
  res.json({
    claimed: state.auth.claimed || envOwner.length > 0,
    envOwnerConfigured: envOwner.length > 0,
    envKitchenConfigured: envKitchen.length > 0,
    hasKitchenPin: envKitchen.length > 0 || Boolean(state.auth.kitchenPinHash),
  });
});

app.post('/api/auth/claim', (req, res) => {
  const state = store.getState();
  if (getEnvOwnerPin().length > 0 || state.auth.claimed) {
    res.status(403).json({ error: 'Staff PIN has already been configured.' });
    return;
  }

  const ownerPin = sanitizeText(req.body?.ownerPin, 20);
  const kitchenPin = sanitizeText(req.body?.kitchenPin, 20);
  const restaurantName = sanitizeText(req.body?.restaurantName, 80);
  const upiId = sanitizeText(req.body?.upiId, 80);

  if (ownerPin.length < 4) {
    res.status(400).json({ error: 'Owner PIN must be at least 4 characters.' });
    return;
  }
  if (kitchenPin && kitchenPin.length < 4) {
    res.status(400).json({ error: 'Kitchen PIN must be at least 4 characters.' });
    return;
  }

  state.auth.ownerPinHash = hashPin(ownerPin);
  state.auth.kitchenPinHash = kitchenPin ? hashPin(kitchenPin) : null;
  state.auth.claimed = true;

  if (restaurantName) {
    state.settings.restaurantName = restaurantName;
    state.settings.upiPayeeName = restaurantName;
  }
  if (upiId) {
    state.settings.upiId = upiId;
  }

  store.save();

  const token = signToken('owner');
  res.json({ token, role: 'owner', settings: state.settings });
});

app.post('/api/auth/login', (req, res) => {
  const role = req.body?.role === 'kitchen' ? 'kitchen' : 'owner';
  const pin = sanitizeText(req.body?.pin, 20);
  if (!pin) {
    res.status(400).json({ error: 'Please enter your PIN.' });
    return;
  }

  const state = store.getState();
  const envOwner = getEnvOwnerPin();
  const envKitchen = getEnvKitchenPin();

  let validOwner = false;
  if (envOwner) {
    validOwner = constantTimeStringCompare(pin, envOwner);
  } else if (state.auth.ownerPinHash) {
    validOwner = verifyPinHash(pin, state.auth.ownerPinHash);
  }

  if (role === 'owner') {
    if (!validOwner) {
      res.status(401).json({ error: 'Invalid Owner PIN.' });
      return;
    }
    res.json({ token: signToken('owner'), role: 'owner' });
    return;
  }

  // Kitchen login accepts either Kitchen PIN or Owner PIN
  let validKitchen = validOwner;
  if (!validKitchen) {
    if (envKitchen) {
      validKitchen = constantTimeStringCompare(pin, envKitchen);
    } else if (state.auth.kitchenPinHash) {
      validKitchen = verifyPinHash(pin, state.auth.kitchenPinHash);
    }
  }

  if (!validKitchen) {
    res.status(401).json({ error: 'Invalid Kitchen PIN.' });
    return;
  }
  res.json({ token: signToken('kitchen'), role: 'kitchen' });
});

app.post('/api/auth/update-pins', requireRole(['owner']), (req: AuthenticatedRequest, res) => {
  const state = store.getState();
  const newOwnerPin = sanitizeText(req.body?.ownerPin, 20);
  const newKitchenPin = sanitizeText(req.body?.kitchenPin, 20);

  if (newOwnerPin) {
    if (newOwnerPin.length < 4) {
      res.status(400).json({ error: 'Owner PIN must be at least 4 characters.' });
      return;
    }
    state.auth.ownerPinHash = hashPin(newOwnerPin);
    state.auth.claimed = true;
  }

  if (req.body?.kitchenPin !== undefined) {
    if (newKitchenPin === '') {
      state.auth.kitchenPinHash = null;
    } else if (newKitchenPin.length < 4) {
      res.status(400).json({ error: 'Kitchen PIN must be at least 4 characters.' });
      return;
    } else {
      state.auth.kitchenPinHash = hashPin(newKitchenPin);
    }
  }

  store.save();
  res.json({ ok: true, hasKitchenPin: Boolean(state.auth.kitchenPinHash || getEnvKitchenPin()) });
});

// --- Public Customer QR Routes ---
app.get('/api/public/bootstrap', (req, res) => {
  const state = store.getState();
  const tableCode = sanitizeText(req.query.table, 24).toUpperCase() || 'T1';
  const matchedTable = state.tables.find(
    (t) => t.code.toUpperCase() === tableCode && t.active
  );

  const twelveHoursAgo = Date.now() - 1000 * 60 * 60 * 12;
  const tableOrders = state.orders
    .filter(
      (o) =>
        o.tableCode.toUpperCase() === tableCode &&
        o.status !== 'cancelled' &&
        new Date(o.createdAt).getTime() >= twelveHoursAgo
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  res.json({
    settings: state.settings,
    menu: state.menu,
    table: matchedTable ?? {
      id: `dynamic-${tableCode}`,
      code: tableCode,
      label: tableCode.startsWith('T') && /^\d+$/.test(tableCode.slice(1))
        ? `Table ${tableCode.slice(1)}`
        : `Table ${tableCode}`,
      seats: 4,
      active: true,
    },
    tables: state.tables.filter((t) => t.active),
    orders: tableOrders,
  });
});

app.post('/api/orders', (req, res) => {
  const state = store.getState();
  const tableCode = sanitizeText(req.body?.tableCode, 24).toUpperCase();
  const customerName = sanitizeText(req.body?.customerName, 60) || 'Guest';
  const customerNote = sanitizeText(req.body?.customerNote, 240);
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

  if (!tableCode) {
    res.status(400).json({ error: 'Table code is required.' });
    return;
  }
  if (rawItems.length === 0) {
    res.status(400).json({ error: 'Please select at least one item to order.' });
    return;
  }

  const matchedTable = state.tables.find((t) => t.code.toUpperCase() === tableCode);
  const tableLabel =
    matchedTable?.label ??
    (tableCode.startsWith('T') && /^\d+$/.test(tableCode.slice(1))
      ? `Table ${tableCode.slice(1)}`
      : `Table ${tableCode}`);

  const orderItems: OrderItem[] = [];
  for (const entry of rawItems) {
    const menuItemId = sanitizeText(entry?.menuItemId, 60);
    const quantity = Number(entry?.quantity);
    const note = sanitizeText(entry?.note, 120);

    if (!menuItemId || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      res.status(400).json({ error: 'Invalid item quantity in cart.' });
      return;
    }

    const menuItem = state.menu.find((m) => m.id === menuItemId);
    if (!menuItem) {
      res.status(400).json({ error: 'One or more selected menu items no longer exist.' });
      return;
    }
    if (!menuItem.available) {
      res.status(400).json({ error: `"${menuItem.name}" is currently out of stock.` });
      return;
    }

    orderItems.push({
      menuItemId: menuItem.id,
      name: menuItem.name,
      price: menuItem.price,
      quantity,
      isVeg: menuItem.isVeg,
      ...(note ? { note } : {}),
    });
  }

  const subtotal = orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const taxRate = Math.max(0, Math.min(30, Number(state.settings.taxRatePercent) || 0));
  const taxAmount = Math.round((subtotal * taxRate) / 100);
  const totalAmount = subtotal + taxAmount;

  state.orderSeq += 1;
  const nowIso = new Date().toISOString();
  const newOrder: Order = {
    id: crypto.randomUUID(),
    orderNumber: `ORD-${state.orderSeq}`,
    tableCode,
    tableLabel,
    customerName,
    customerNote,
    items: orderItems,
    subtotal,
    taxAmount,
    totalAmount,
    status: 'pending_owner',
    paymentStatus: 'unpaid',
    paymentMethod: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    kotPrintedCount: 0,
  };

  state.orders.unshift(newOrder);
  if (state.orders.length > 500) {
    state.orders = state.orders.slice(0, 500);
  }
  store.save();

  broadcastEvent('order:created', newOrder, {
    owner: true,
    tableCode,
  });

  res.status(201).json(newOrder);
});

// --- Owner & Kitchen Protected Bootstrap ---
app.get('/api/owner/bootstrap', requireRole(['owner']), (_req, res) => {
  const state = store.getState();
  res.json({
    settings: state.settings,
    menu: state.menu,
    tables: state.tables,
    orders: state.orders,
  });
});

app.get('/api/kitchen/bootstrap', requireRole(['owner', 'kitchen']), (_req, res) => {
  const state = store.getState();
  const activeOrders = state.orders.filter((o) =>
    ['sent_to_kitchen', 'preparing', 'ready'].includes(o.status)
  );
  res.json({
    settings: state.settings,
    orders: activeOrders,
  });
});

// --- Settings Management (Owner) ---
app.put('/api/settings', requireRole(['owner']), (req, res) => {
  const state = store.getState();
  const body = req.body || {};

  const restaurantName = sanitizeText(body.restaurantName, 80);
  if (!restaurantName) {
    res.status(400).json({ error: 'Restaurant / Business name is required.' });
    return;
  }

  const taxRate = Number(body.taxRatePercent);
  const updated: BusinessSettings = {
    restaurantName,
    tagline: sanitizeText(body.tagline, 140),
    address: sanitizeText(body.address, 180),
    phone: sanitizeText(body.phone, 32),
    gstNumber: sanitizeText(body.gstNumber, 32),
    taxRatePercent: Number.isFinite(taxRate) ? Math.max(0, Math.min(30, taxRate)) : state.settings.taxRatePercent,
    currencySymbol: sanitizeText(body.currencySymbol, 5) || '₹',
    upiId: sanitizeText(body.upiId, 80),
    upiPayeeName: sanitizeText(body.upiPayeeName, 80) || restaurantName,
    paymentMethods: {
      upi: Boolean(body.paymentMethods?.upi),
      cash: Boolean(body.paymentMethods?.cash),
      card: Boolean(body.paymentMethods?.card),
    },
    receiptFooter: sanitizeText(body.receiptFooter, 160),
    printerPaperWidth: body.printerPaperWidth === '80mm' ? '80mm' : '58mm',
    autoPrintOnKitchenReceive: Boolean(body.autoPrintOnKitchenReceive),
  };

  state.settings = updated;
  store.save();

  broadcastEvent('settings:updated', updated, {
    owner: true,
    kitchen: true,
    allCustomers: true,
  });

  res.json(updated);
});

// --- Menu Management (Owner) ---
app.post('/api/menu', requireRole(['owner']), (req, res) => {
  const state = store.getState();
  const name = sanitizeText(req.body?.name, 80);
  const category = sanitizeText(req.body?.category, 40) || 'Main Course';
  const price = Number(req.body?.price);
  const description = sanitizeText(req.body?.description, 240);
  const prepTimeMins = Number(req.body?.prepTimeMins);

  if (!name || !Number.isFinite(price) || price < 0 || price > 100000) {
    res.status(400).json({ error: 'Valid dish name and price are required.' });
    return;
  }

  const newItem: MenuItem = {
    id: `item-${crypto.randomUUID().slice(0, 8)}`,
    name,
    category,
    price: Math.round(price),
    description,
    isVeg: req.body?.isVeg !== false,
    available: req.body?.available !== false,
    imageUrl: sanitizeImageUrl(req.body?.imageUrl),
    prepTimeMins: Number.isFinite(prepTimeMins) ? Math.max(1, Math.min(120, Math.round(prepTimeMins))) : 12,
  };

  state.menu.push(newItem);
  store.save();

  broadcastEvent('menu:updated', state.menu, {
    owner: true,
    allCustomers: true,
  });

  res.status(201).json(newItem);
});

app.put('/api/menu/:id', requireRole(['owner']), (req, res) => {
  const state = store.getState();
  const idx = state.menu.findIndex((m) => m.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Menu item not found.' });
    return;
  }

  const existing = state.menu[idx];
  const name = req.body?.name !== undefined ? sanitizeText(req.body.name, 80) : existing.name;
  const price = req.body?.price !== undefined ? Number(req.body.price) : existing.price;

  if (!name || !Number.isFinite(price) || price < 0 || price > 100000) {
    res.status(400).json({ error: 'Valid dish name and price are required.' });
    return;
  }

  const updated: MenuItem = {
    ...existing,
    name,
    category: req.body?.category !== undefined ? sanitizeText(req.body.category, 40) || existing.category : existing.category,
    price: Math.round(price),
    description: req.body?.description !== undefined ? sanitizeText(req.body.description, 240) : existing.description,
    isVeg: req.body?.isVeg !== undefined ? Boolean(req.body.isVeg) : existing.isVeg,
    available: req.body?.available !== undefined ? Boolean(req.body.available) : existing.available,
    imageUrl: req.body?.imageUrl !== undefined ? sanitizeImageUrl(req.body.imageUrl) : existing.imageUrl,
    prepTimeMins:
      req.body?.prepTimeMins !== undefined && Number.isFinite(Number(req.body.prepTimeMins))
        ? Math.max(1, Math.min(120, Math.round(Number(req.body.prepTimeMins))))
        : existing.prepTimeMins,
  };

  state.menu[idx] = updated;
  store.save();

  broadcastEvent('menu:updated', state.menu, {
    owner: true,
    allCustomers: true,
  });

  res.json(updated);
});

app.delete('/api/menu/:id', requireRole(['owner']), (req, res) => {
  const state = store.getState();
  const before = state.menu.length;
  state.menu = state.menu.filter((m) => m.id !== req.params.id);
  if (state.menu.length === before) {
    res.status(404).json({ error: 'Menu item not found.' });
    return;
  }
  store.save();

  broadcastEvent('menu:updated', state.menu, {
    owner: true,
    allCustomers: true,
  });

  res.json({ ok: true });
});

// --- Table Management (Owner) ---
app.post('/api/tables', requireRole(['owner']), (req, res) => {
  const state = store.getState();
  const rawCode = sanitizeText(req.body?.code, 16).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const label = sanitizeText(req.body?.label, 40);
  const seats = Number(req.body?.seats);

  if (!rawCode || !label) {
    res.status(400).json({ error: 'Table code and label are required.' });
    return;
  }
  if (state.tables.some((t) => t.code.toUpperCase() === rawCode)) {
    res.status(409).json({ error: `Table code "${rawCode}" already exists.` });
    return;
  }

  const newTable: RestaurantTable = {
    id: `tbl-${crypto.randomUUID().slice(0, 8)}`,
    code: rawCode,
    label,
    seats: Number.isFinite(seats) ? Math.max(1, Math.min(30, Math.round(seats))) : 4,
    active: true,
  };

  state.tables.push(newTable);
  store.save();

  broadcastEvent('tables:updated', state.tables, { owner: true });
  res.status(201).json(newTable);
});

app.delete('/api/tables/:id', requireRole(['owner']), (req, res) => {
  const state = store.getState();
  const before = state.tables.length;
  state.tables = state.tables.filter((t) => t.id !== req.params.id);
  if (state.tables.length === before) {
    res.status(404).json({ error: 'Table not found.' });
    return;
  }
  store.save();

  broadcastEvent('tables:updated', state.tables, { owner: true });
  res.json({ ok: true });
});

// --- Order Lifecycle (Owner & Kitchen) ---
const VALID_STATUSES: OrderStatus[] = [
  'pending_owner',
  'sent_to_kitchen',
  'preparing',
  'ready',
  'served',
  'cancelled',
];

app.patch('/api/orders/:id/status', requireRole(['owner', 'kitchen']), (req: AuthenticatedRequest, res) => {
  const state = store.getState();
  const order = state.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const nextStatus = req.body?.status as OrderStatus;
  if (!VALID_STATUSES.includes(nextStatus)) {
    res.status(400).json({ error: 'Invalid order status.' });
    return;
  }

  if (req.staff?.role === 'kitchen') {
    if (!['preparing', 'ready', 'served'].includes(nextStatus)) {
      res.status(403).json({ error: 'Kitchen can only mark orders as Preparing, Ready, or Served.' });
      return;
    }
  }

  const nowIso = new Date().toISOString();
  order.status = nextStatus;
  order.updatedAt = nowIso;
  if (nextStatus === 'sent_to_kitchen' && !order.sentToKitchenAt) {
    order.sentToKitchenAt = nowIso;
  }

  store.save();

  broadcastEvent('order:updated', order, {
    owner: true,
    kitchen: true,
    tableCode: order.tableCode,
  });

  res.json(order);
});

app.patch('/api/orders/:id/pay', requireRole(['owner']), (req, res) => {
  const state = store.getState();
  const order = state.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const method = req.body?.paymentMethod as PaymentMethod;
  if (method !== 'upi' && method !== 'cash' && method !== 'card') {
    res.status(400).json({ error: 'Select UPI, Cash, or Card payment method.' });
    return;
  }

  const nowIso = new Date().toISOString();
  order.paymentStatus = 'paid';
  order.paymentMethod = method;
  order.paidAt = nowIso;
  order.updatedAt = nowIso;
  if (order.status === 'ready') {
    order.status = 'served';
  }

  store.save();

  broadcastEvent('order:updated', order, {
    owner: true,
    kitchen: true,
    tableCode: order.tableCode,
  });

  res.json(order);
});

app.post('/api/orders/:id/kot-printed', requireRole(['owner', 'kitchen']), (req, res) => {
  const state = store.getState();
  const order = state.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  order.kotPrintedCount += 1;
  order.updatedAt = new Date().toISOString();
  store.save();

  broadcastEvent('order:updated', order, {
    owner: true,
    kitchen: true,
  });

  res.json(order);
});

// --- Frontend Serving (Vite Dev Middleware or Static Production) ---
async function setupFrontend() {
  const isProd =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start';

  const distDir = path.resolve(process.cwd(), 'dist');

  if (isProd && fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }
}

setupFrontend()
  .then(() => {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`DineFlow POS server running on http://0.0.0.0:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
