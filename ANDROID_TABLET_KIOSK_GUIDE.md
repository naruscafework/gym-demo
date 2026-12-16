# Warrior Gym — Android Tablet Installation & Kiosk Lockdown Guide

This guide describes how to configure an internal Android tablet permanently mounted inside Warrior Gym for `/kiosk` self-attendance while preventing members from escaping into Owner/Staff management dashboards or tablet system apps.

> **Important Security Note:** Browser standalone mode (`manifest.webmanifest`) removes the address bar, **but it is not a device-level security boundary by itself**. Always combine PWA standalone mode with Android Screen Pinning or Managed Device Lock-Task mode on the physical tablet.

---

## 1. Prerequisites
- Android tablet running Android 10+ with **Google Chrome** updated.
- HTTPS frontend URL (production Netlify deployment: `https://gym-demo11.netlify.app/kiosk`) — HTTPS is required for Web Crypto PBKDF2 offline PIN verification and Service Worker registration.
- Owner account logged in on the **Owner's separate personal phone/laptop** (never log in as Owner or Staff on the tablet).

---

## 2. Step-by-Step Tablet Setup

### Step A — Register the Tablet on Owner's Device
1. On the Owner's phone/laptop, open the Owner Dashboard and navigate to **Settings → Kiosk Tablets & PINs** (or **Attendance → Kiosk Tablets & PINs**).
2. Click **Set Maintenance PIN** and configure a private 4–8 digit Maintenance PIN (only shared with trusted Owner maintenance).
3. Click **Register Kiosk Tablet** (e.g., Name: `Reception Android Tablet`, Location: `Main Entrance`).
4. Copy the generated **Device Code** (`KSK-XXXXXX`) and **One-Time Activation Code** (`XXXX-XXXX`).

### Step B — Install `/kiosk` as a Full-Screen Android PWA
1. On the **Android gym tablet**, open Google Chrome and go directly to:
   ```text
   https://<your-frontend-domain>/kiosk
   ```
   *(Do NOT open `/`, `/login`, `/staff`, or sign into any Owner/Staff/Member account on Chrome on this tablet.)*
2. Wait 3–5 seconds for the page and Service Worker (`/sw.js`) to finish loading.
3. Open Chrome menu (**⋮**) → **Add to Home screen** → **Install** (*Warrior Gym Attendance Kiosk*).
4. Close the Chrome browser tab and launch **Warrior Kiosk** from the Android Home Screen icon (it opens in standalone full-screen mode pointed exclusively to `/kiosk`).

### Step C — Pair the Tablet
1. On the **Warrior Kiosk** activation screen, enter:
   - **Device Code** (`KSK-XXXXXX`)
   - **One-Time Activation Code** (`XXXX-XXXX`)
2. Tap **Activate Kiosk Tablet**.
3. The tablet downloads the masked offline member directory and cryptographic PIN verifiers into IndexedDB (`warrior_gym_kiosk`).

### Step D — Assign Member Attendance PINs
1. On the Owner's device, open each member's profile (**Members → Open Profile → Set Kiosk PIN**) or use **Kiosk Tablets & PINs → Member Kiosk PIN Setup & Reset**.
2. Assign an individual 4–6 digit PIN (6 digits recommended) and share it privately with that member.
3. Connected tablets sync updated directories automatically when online, on focus/reconnect, and every 45 seconds.

---

## 3. Enabling Android Device Kiosk / Lockdown Mode

### Option 1 — Built-In Android App Pinning (Quick, No MDM Required)
1. Open Android **Settings → Security & privacy → More security settings → App pinning** (on Samsung: **Biometrics and security → Other security settings → Pin windows**).
2. Enable **App pinning** AND enable **Ask for PIN before unpinning** (use a tablet device lock PIN known **only to the Owner**).
3. Launch **Warrior Kiosk** from the Home Screen.
4. Open Android Recents / Overview screen, tap the **Warrior Kiosk** app icon at the top, and choose **Pin** / **Pin this app**.
5. Result: Back, Home, Recents, notifications, and Chrome tabs are locked; exiting requires the Owner's tablet screen-lock PIN.

### Option 2 — Dedicated Android Enterprise / Managed Lock-Task Mode (Recommended for Permanent Unattended Tablets)
- If managing the tablet with Android Management API / Managed Google Play / kiosk MDM (e.g., Headwind MDM or ManageEngine Free Tier for 1 device):
  - Provision Chrome / Trusted Web Activity (TWA) pinned exclusively to `https://<your-frontend-domain>/kiosk` inside Android Lock Task mode (`setLockTaskPackages`).
  - Disable Factory Reset without Owner account (FRP enabled), disable USB debugging (`ADB`), disable Settings access, and set screen sleep timeout to stay awake on charger (`Stay awake` while plugged in, with auto-dimming if supported).

---

## 4. Day-to-Day Tablet Maintenance & Recovery
- **Opening Tablet Maintenance Panel**: Press and hold the bottom device status footer (`Device KSK-XXXXXX • Offline-First Attendance Terminal`) for **3 seconds**, then enter the **Owner Maintenance PIN** (requires internet because verification happens server-side on MongoDB/Render).
- **If a Tablet Is Lost or Compromised**: Immediately open **Settings → Kiosk Tablets & PINs** from the Owner's device and click **Revoke** on that device. All future sync/directory calls from that tablet are rejected (`403 KIOSK_DEVICE_REVOKED`).
- **Offline Behavior**: If gym Wi-Fi drops, existing paired members with configured PINs can continue checking in and checking out cleanly. Events are stored in IndexedDB (`PENDING`) and upload automatically when internet returns. Note that newly suspended accounts or brand-new PIN changes made while the tablet is offline take effect on the tablet after its next online directory refresh.
