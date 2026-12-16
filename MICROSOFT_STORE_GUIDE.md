# Publishing Axel AI Writer to the Microsoft Store & Building the Windows Installer

Axel AI Writer packages into three Windows deliverables from the same codebase:

1. **Windows Setup Installer (`.exe`)** — Guided NSIS Setup wizard (`Axel-AI-Writer-Setup-2.1.0.exe`) with EULA agreement, custom install path, Start Menu & Desktop shortcuts, `axel-writer://` protocol, Windows Explorer `.txt`/`.md` right-click integration, and clean Windows uninstaller.
2. **Microsoft Store Package (`.appx` / MSIX)** — Store-ready Windows AppX package (`Axel-AI-Writer-Store-2.1.0-x64.appx`) with verified 32-bit PNG Store tiles (`StoreLogo`, `Square44x44Logo`, `Square150x150Logo`, `Wide310x150Logo`, `SplashScreen`), startup task registration, and `axel-writer://` protocol declaration.
3. **Standalone Portable Executable (`.exe`)** — Zero-install single binary (`Axel-AI-Writer-Portable-2.1.0.exe`).

---

## 1. Local Build Commands (Windows 10 / 11)

```powershell
npm install
npm run desktop:install

# Build Windows Setup Installer (.exe) only:
npm run desktop:dist:installer

# Build Microsoft Store (.appx) package only:
npm run desktop:dist:store

# Build ALL three (Setup Installer + Microsoft Store .appx + Portable .exe):
npm run desktop:dist:win
```

Output files appear in `electron/release/`.

---

## 2. Publishing to Microsoft Partner Center (Microsoft Store)

1. Open [Microsoft Partner Center](https://partner.microsoft.com/dashboard) → **Apps and games** → **New product** → reserve the name **Axel AI Writer**.
2. Go to **Product management** → **Product Identity** and copy these three values:
   - **Package/Identity/Name** (e.g. `12345AxelAIWriter.AxelAIWriter`)
   - **Package/Identity/Publisher** (e.g. `CN=XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX`)
   - **Package/Properties/PublisherDisplayName** (your Microsoft Partner Center publisher name)
3. Add those three values as **GitHub Repository Secrets** (Settings → Secrets and variables → Actions):
   - `MS_STORE_IDENTITY_NAME`
   - `MS_STORE_PUBLISHER`
   - `MS_STORE_PUBLISHER_DISPLAY_NAME`
4. Run the **Windows Desktop Release** workflow in GitHub Actions (or push a version tag such as `v2.1.0`).
5. Download `Axel-AI-Writer-Store-<version>-x64.appx` from the workflow artifacts or GitHub Release and upload it directly in Partner Center → **Packages**.
   - Microsoft Store signs the `.appx` automatically during Store certification (no paid EV code-signing certificate is required for Store submissions).
   - Under **Submission options**, note that the package uses Electron Desktop Bridge (`runFullTrust`) to provide the global rewrite hotkey, local `match-my-writing-style` skill file sync, and Windows DPAPI encryption.

---

## 3. Direct Sideloading on Windows 11 (Without Store Submission)

For private installation on your own Windows PCs:
- Prefer **`Axel-AI-Writer-Setup-<version>.exe`** (no developer certificate needed—just double-click and follow the Setup wizard).
- If installing the `.appx` locally outside the Microsoft Store, sign it with a local code-signing cert or enable **Windows Settings → System → For developers → Developer Mode** first.
