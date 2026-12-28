# Bunny Android (Trusted Web Activity)

This app opens the live Bunny site at `https://playbunny.app` in a Trusted Web Activity. The Android UI is the same web UI used on iPhone and desktop, so new web deploys show up without a separate native redesign.

- Package: `www.playbunny.app`
- versionCode: `2`
- versionName: `1.0.1`
- Upload key alias: `bunny-upload`

TWA is the right wrapper here. It uses Chrome, keeps cookies and Stripe Checkout returns on `playbunny.app`, handles the system back button, and verifies the site with Digital Asset Links. A Capacitor WebView would also show the site, but it would be a second browser engine with extra cookie, checkout-return, and back-stack work.

## Why not the old Expo app

The previous Play build was a native Expo UI. It did not use the pink/white/gold web theme, hero, or current Control Center. This project replaces that shell. Do not ship `apps/mobile` as the Play update.

## Icons

`apps/mobile/assets/icon.png` is truncated and must not be used. No separate good icon copies were in the repo. Launcher and splash assets here were generated from the intact web mark in `apps/web/public/favicon.svg`.

## Digital Asset Links

`https://playbunny.app/.well-known/assetlinks.json` must list:

1. Upload cert SHA-256 `1F:48:55:9B:B1:19:4F:9C:F7:5F:5D:B8:10:BF:51:A7:8C:CC:E5:9E:D9:C2:79:13:B6:69:25:3B:52:32:53:F1`
2. Play App Signing cert SHA-256, copied from Play Console → App integrity. Replace `REPLACE_WITH_PLAY_APP_SIGNING_CERT_SHA256` in `apps/web/public/.well-known/assetlinks.json`, then deploy the web app.

Until the Play signing fingerprint is published, Chrome may show a URL bar instead of a full Trusted Web Activity.

## Build on the owner machine

Do not commit the keystore, passwords, APK, or AAB. Do not upload from this repo automation.

```bash
cd apps/android
# JDK 17+ and Android SDK 35 required. Create local.properties with sdk.dir=...
export BUNNY_UPLOAD_STORE_FILE="/absolute/path/to/upload.keystore"
export BUNNY_UPLOAD_STORE_PASSWORD="..."
export BUNNY_UPLOAD_KEY_ALIAS="bunny-upload"
export BUNNY_UPLOAD_KEY_PASSWORD="..."
./gradlew bundleRelease
```

The signed bundle is `app/build/outputs/bundle/release/app-release.aab`.

If the Gradle wrapper is missing, install Gradle 8.9+ and run `gradle bundleRelease` from `apps/android`.

## Runtime behavior

- Launches `https://playbunny.app/`.
- Status bar uses brand pink `#E11D74`. Splash uses the ivory background and Bunny mark.
- System back navigates web history, then leaves the app.
- Links outside `playbunny.app` / `www.playbunny.app`, including Stripe Checkout, open in a Custom Tab and return through the `https://playbunny.app` success URL.
- Verified App Links open matching `https://playbunny.app/...` URLs in the installed app.

## Play policy note

Membership is a digital subscription. The live web checkout uses Stripe. A Play-distributed app that unlocks digital features generally needs Play Billing, even inside a TWA. Keep that review separate from this UI wrapper. Job and Marketplace payments for real-world services are a different Play category from the $0.99 membership.
