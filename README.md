# Lushai Tutorial — iOS CI Build Setup

This repo is configured so that every push to `main` automatically builds an
**unsigned iOS `.ipa`** on GitHub's macOS runners (no Mac needed).

---

## 1 · First push to GitHub

```bash
# From inside the project folder
git init
git add .
git commit -m "initial commit — iOS build ready"

# Create an empty GitHub repo, then:
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

---

## 2 · Add GitHub Actions secrets

The web app build needs your Firebase keys and API URL. The workflow reads
them from **repository secrets** instead of `.env` (which is gitignored).

Go to:
> **Repo → Settings → Secrets and variables → Actions → New repository secret**

Add every row from the table below.  Copy the values from your local `client/.env`:

| Secret name | Where to find the value |
|---|---|
| `VITE_API_URL` | Your deployed backend URL, e.g. `https://api.lushaitutorial.in/api` |
| `VITE_FIREBASE_API_KEY` | Firebase Console → Project Settings → Web app |
| `VITE_FIREBASE_AUTH_DOMAIN` | same |
| `VITE_FIREBASE_PROJECT_ID` | same |
| `VITE_FIREBASE_STORAGE_BUCKET` | same |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | same |
| `VITE_FIREBASE_APP_ID` | same |
| `VITE_BUNNY_LIBRARY_ID` | Bunny Dashboard → Video Library → Library ID |

---

## 3 · Trigger a build

A build starts automatically on every push to `main` that touches the `client/`
folder or the workflow file itself.

You can also trigger one manually:
> **Repo → Actions → "Build iOS App" → Run workflow**

---

## 4 · Download the `.ipa`

1. Go to **Repo → Actions** and open the latest **"Build iOS App"** run.
2. Scroll to **Artifacts** at the bottom.
3. Download **`LushaiTutorial-unsigned-ipa`** (a `.zip` containing the `.ipa`).

Artifacts are kept for **14 days**.

---

## 5 · Sign and install the `.ipa` (no Mac needed)

The `.ipa` is a complete app build — it just isn't signed yet.

### Option A — Sideloadly (Windows / Mac, free Apple ID)
1. Download [Sideloadly](https://sideloadly.io/)
2. Plug your iPhone in via USB
3. Drag the `.ipa` into Sideloadly, sign in with your Apple ID, click **Start**
4. The app installs — you must trust the developer certificate on the device:
   Settings → General → VPN & Device Management → trust your Apple ID

### Option B — AltStore (Windows / Mac, free Apple ID)
Similar to Sideloadly; see [altstore.io](https://altstore.io/)

### Option C — Once you have a Mac (paid developer account)
1. Open `client/ios/App/App.xcodeproj` in Xcode
2. Select your **Team** in Signing & Capabilities
3. **Product → Archive → Distribute App** to get a properly signed `.ipa`
   or to upload directly to TestFlight / App Store

---

## Project layout

```
.
├── client/           Vite + React + Capacitor web app
│   ├── ios/          Native iOS project (Xcode)
│   │   └── App/
│   │       ├── App.xcodeproj/
│   │       │   └── xcshareddata/xcschemes/App.xcscheme  ← shared CI scheme
│   │       ├── CapApp-SPM/Package.swift                 ← SPM plugin deps
│   │       └── App/
│   │           ├── AppDelegate.swift
│   │           ├── AppBridgeViewController.swift        ← landscape unlock
│   │           └── ScreenOrientationPlugin.swift        ← native plugin
│   ├── src/
│   └── capacitor.config.ts
└── server/           Node.js / Express backend
```
