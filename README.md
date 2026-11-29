# DineFlow POS — Restaurant QR Ordering & Kitchen KOT System

A lightweight, real-time restaurant operations platform built for compact 2–3 person teams (Owner/Counter + Kitchen Team) and dine-in guests.

## Core Workflow

1. **Permanent Table QR Codes (`/?table=T1`)**
   - Generate and download printable PNG QR tent cards from the Owner Desk once per table.
   - QR links encode only the table code (`/?table=T1`), so **printed QR codes never break** when you update menu items, prices, restaurant branding, or UPI details.
   - Guests scan with any phone camera—no app install required—to browse the live menu, filter Pure Veg, add dish notes, place orders, track live kitchen progress, and pay via **Dynamic UPI QR** (exact bill amount pre-filled).

2. **Owner Laptop Desk (`/?mode=owner`)**
   - **Instant Order Popups + Sound Alerts:** Real-time WebSocket notifications pop up with table number, items, guest notes, and total amount.
   - **One-Click Kitchen Transfer:** Accept and forward orders directly to the Kitchen Tablet.
   - **Live Menu Manager:** Add, edit, delete dishes, and toggle stock availability with instant sync to all customer phones.
   - **Counter Billing & Ledger:** Show Dynamic UPI QR codes, settle bills as **UPI / Cash / Card Paid**, print 58mm/80mm tax receipts, view sales summaries, and export **Order History CSV**.
   - **Full Business Customization:** Configure restaurant name, tagline, address, phone, GSTIN, tax %, currency symbol, merchant UPI ID & payee name, accepted payment methods, thermal paper width (`58mm` / `80mm`), and Owner/Kitchen PINs.

3. **Kitchen Android Tablet & Thermal Printer (`/?mode=kitchen`)**
   - High-contrast dark display built for busy kitchens with large touch controls (`Start Cooking`, `Mark Order Ready`, `Served`).
   - **Bluetooth Auto-Print (ESC/POS):** Pair a 58mm or 80mm BLE thermal printer directly in Chrome on an Android tablet for automatic KOT printing the instant the Owner transfers an order.
   - **RawBT & System Print Support:** Includes one-tap **Android RawBT** deep-link printing for Classic SPP Bluetooth printers as well as formatted 58mm/80mm browser printing.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons, `qrcode`
- **Backend & Real-Time:** Node.js, Express, WebSockets (`ws`), atomic JSON persistence (`./data/restaurant-db.json`)
- **Security:** `scrypt` PIN hashing, HMAC-SHA256 `Bearer` session tokens, server-side authoritative menu pricing & tax calculations

---

## Setup & Running Locally

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment (Optional)
Copy `.env.example` to `.env` if you want to pre-configure staff PINs:
```env
OWNER_PIN=1234
KITCHEN_PIN=5678
```
> If `OWNER_PIN` is left unset, the app presents a **First-Time Restaurant Setup** form when you open **Owner Desk** so you can set your restaurant name, UPI ID, and PINs directly in the UI.

### 3. Development
```bash
npm run dev
```
Runs the Express + WebSocket + Vite dev server on **http://localhost:3000**.

### 4. Production Build & Start
```bash
npm run build
npm start
```

### 5. Type Check
```bash
npm run lint
```

---

## Role URLs

| Role | URL | Device |
| :--- | :--- | :--- |
| Role Launcher | `/` | Any |
| Owner Counter Desk | `/?mode=owner` | Laptop / Counter |
| Kitchen Display + Printer | `/?mode=kitchen` | Android Tablet + 58mm/80mm BT Printer |
| Customer Table Menu | `/?table=T1` | Customer Mobile (via Table QR) |
