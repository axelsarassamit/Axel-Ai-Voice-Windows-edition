import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  ExternalLink,
  FolderSync,
  Globe,
  KeyRound,
  Monitor,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import {
  getDesktopBridge,
  type DesktopVaultStatus,
} from "../lib/desktopBridge";
import { AxelLogo } from "./UiPrimitives";
import { PWAInstallButton } from "./PWAInstallButton";

const CLOUD_CREDENTIALS_URL =
  "https://console.cloud.google.com/apis/credentials?project=gen-lang-client-0627004750";

export function GoogleSignInButton({
  onClick,
  disabled,
  label = "Sign in with Google",
}: {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-6 py-3 rounded-full bg-white text-[#1F1F1F] hover:bg-[#F2F2F2] active:scale-[0.99] font-medium text-sm shadow-lg border border-[#747775]/40 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
    >
      <svg
        version="1.1"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        className="w-5 h-5 shrink-0 block"
        aria-hidden="true"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
        <path fill="none" d="M0 0h48v48H0z" />
      </svg>
      <span>{disabled ? "Signing in…" : label}</span>
    </button>
  );
}

export function SignedOutConnect({
  onSignIn,
  onSignInViaStudioBridge,
  onContinueOfflineDesktop,
  isSigningIn,
  notice,
  desktopBridgeActive = false,
  desktopBridgeDone = false,
  androidBridgeActive = false,
  androidBridgeUrl = null,
}: {
  onSignIn: () => void;
  onSignInViaStudioBridge?: () => void;
  onContinueOfflineDesktop?: () => void;
  isSigningIn: boolean;
  notice: string | null;
  desktopBridgeActive?: boolean;
  desktopBridgeDone?: boolean;
  androidBridgeActive?: boolean;
  androidBridgeUrl?: string | null;
}) {
  const desktop = getDesktopBridge();
  const [vault, setVault] = useState<DesktopVaultStatus | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [clientIdInput, setClientIdInput] = useState("");
  const [clientSecretInput, setClientSecretInput] = useState("");
  const [setupError, setSetupError] = useState<string | null>(null);
  const [savingOAuth, setSavingOAuth] = useState(false);

  useEffect(() => {
    if (!desktop) return;
    void desktop.getVaultStatus().then(setVault);
  }, [desktop]);

  const handleSaveDesktopOAuthAndSignIn = async () => {
    if (!desktop) return;
    setSavingOAuth(true);
    setSetupError(null);
    try {
      const res = await desktop.saveGoogleDesktopOAuth(
        clientIdInput.trim(),
        clientSecretInput.trim()
      );
      if (!res.ok) {
        setSetupError(res.error || "Could not save Desktop OAuth credentials.");
        return;
      }
      if (res.status) setVault(res.status);
      setClientIdInput("");
      setClientSecretInput("");
      setSetupOpen(false);
      onSignIn();
    } finally {
      setSavingOAuth(false);
    }
  };

  const handleClearCustomOAuth = async () => {
    if (!desktop) return;
    setSavingOAuth(true);
    setSetupError(null);
    try {
      const status = await desktop.clearGoogleDesktopOAuth();
      setVault(status);
      setClientIdInput("");
      setClientSecretInput("");
    } finally {
      setSavingOAuth(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070B12] text-[#F5F8FC] flex items-center justify-center p-4">
      <div className="w-full max-w-xl space-y-4">
        <div className="relative overflow-hidden rounded-[22px] bg-[#0F1726] border border-[#22334D] shadow-2xl">
          <img
            src="assets/bg_hero_banner.webp"
            alt="Axel AI Writer studio artwork"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(160deg, rgba(7,11,18,0.92) 0%, rgba(15,23,38,0.88) 55%, rgba(7,11,18,0.96) 100%)",
            }}
          />

          <div className="relative p-6 sm:p-8 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl overflow-hidden border border-[#22334D] bg-[#070B12] shrink-0">
                  <AxelLogo className="w-full h-full" />
                </div>
                <div>
                  <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#5CDCE2]">
                    CONNECTED WINDOWS &amp; ANDROID STUDIO
                  </div>
                  <h1 className="text-2xl font-bold text-[#F5F8FC] leading-tight">
                    Axel AI Writer
                  </h1>
                </div>
              </div>
              {!desktop ? <PWAInstallButton compact /> : null}
            </div>

            {desktopBridgeActive ? (
              <div
                className={`rounded-[14px] p-3.5 text-xs border flex items-start gap-2.5 ${
                  desktopBridgeDone
                    ? "bg-[#3DDC97]/15 border-[#3DDC97]/50 text-[#3DDC97]"
                    : "bg-[#5CDCE2]/15 border-[#5CDCE2]/50 text-[#5CDCE2]"
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">
                    {desktopBridgeDone
                      ? "Connected to Axel AI Writer for Windows"
                      : "Connecting your Axel AI Writer Windows App"}
                  </div>
                  <p className="text-[#A5B8D0] mt-0.5">
                    {desktopBridgeDone
                      ? "Google Drive & Gmail access has been sent securely to your Windows desktop app. You can close this browser tab."
                      : "Sign in with Google below and this page will automatically hand your session to the Windows desktop app on localhost."}
                  </p>
                </div>
              </div>
            ) : null}

            {androidBridgeActive ? (
              <div
                className={`rounded-[14px] p-3.5 text-xs border flex items-start gap-2.5 ${
                  androidBridgeUrl
                    ? "bg-[#3DDC97]/15 border-[#3DDC97]/50 text-[#3DDC97]"
                    : "bg-[#5CDCE2]/15 border-[#5CDCE2]/50 text-[#5CDCE2]"
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-2">
                  <div className="font-bold">
                    {androidBridgeUrl
                      ? "Connected! Return to Axel AI Writer on Android"
                      : "Connecting your Axel AI Writer Android App"}
                  </div>
                  <p className="text-[#A5B8D0]">
                    {androidBridgeUrl
                      ? "Tap the button below if Android did not open automatically."
                      : "Sign in with Google below and this page will hand your Google Drive & Gmail session back to the Android app."}
                  </p>
                  {androidBridgeUrl ? (
                    <a
                      href={androidBridgeUrl}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold bg-[#3DDC97] text-[#08131A]"
                    >
                      Open Axel AI Writer on Android
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <h2 className="text-lg font-bold text-[#F5F8FC]">
                Connect your Google account for Drive Sync &amp; Voice Training
              </h2>
              <p className="text-sm text-[#A5B8D0] leading-relaxed">
                Sign in with Google so Axel AI Writer can sync your settings,{" "}
                <span className="font-mono text-[#5CDCE2]">
                  match-my-writing-style
                </span>{" "}
                skill, and trained Voice Packs via your personal{" "}
                <strong className="text-[#F5F8FC]">Google Drive</strong>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-[14px] bg-[#0B1220]/90 border border-[#22334D] p-3 space-y-1.5">
                <Cloud className="w-4 h-4 text-[#5CDCE2]" />
                <div className="font-bold text-[#F5F8FC]">Your Own Drive</div>
                <p className="text-[#A5B8D0] leading-relaxed">
                  Stores settings &amp; skill in{" "}
                  <span className="text-[#F5F8FC]">Axel AI Writer/</span>.
                </p>
              </div>
              <div className="rounded-[14px] bg-[#0B1220]/90 border border-[#22334D] p-3 space-y-1.5">
                <FolderSync className="w-4 h-4 text-[#9B8CFF]" />
                <div className="font-bold text-[#F5F8FC]">
                  Windows + Android
                </div>
                <p className="text-[#A5B8D0] leading-relaxed">
                  Both apps share the exact same settings &amp; Voice Packs.
                </p>
              </div>
              <div className="rounded-[14px] bg-[#0B1220]/90 border border-[#22334D] p-3 space-y-1.5">
                <ShieldCheck className="w-4 h-4 text-[#3DDC97]" />
                <div className="font-bold text-[#F5F8FC]">
                  Scoped Access Only
                </div>
                <p className="text-[#A5B8D0] leading-relaxed">
                  App-created Drive files + read-only Sent mail import on demand.
                </p>
              </div>
            </div>

            {notice ? (
              <div className="rounded-[12px] bg-[#FF6B7A]/15 border border-[#FF6B7A]/50 px-3.5 py-2.5 text-xs text-[#FF6B7A] font-medium leading-relaxed">
                {notice}
              </div>
            ) : null}

            {/* Actions: Desktop Mode vs Web Mode */}
            {desktop ? (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  {vault?.googleClientIdConfigured ? (
                    <GoogleSignInButton
                      onClick={onSignIn}
                      disabled={isSigningIn}
                      label="Sign in with Google (Desktop)"
                    />
                  ) : null}

                  {onSignInViaStudioBridge ? (
                    <button
                      type="button"
                      disabled={isSigningIn}
                      onClick={onSignInViaStudioBridge}
                      className={`inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-sm font-bold transition-all cursor-pointer disabled:opacity-60 ${
                        vault?.googleClientIdConfigured
                          ? "bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60"
                          : "bg-[#5CDCE2] text-[#08131A] hover:brightness-105 shadow-lg"
                      }`}
                    >
                      <Globe className="w-4 h-4" />
                      {isSigningIn
                        ? "Waiting for browser…"
                        : "Quick Sign-In via Web Studio"}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setSetupOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#F5F8FC] hover:border-[#9B8CFF]/60 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[#9B8CFF]" />
                    {vault?.googleClientIdConfigured
                      ? "Desktop OAuth Settings"
                      : "Set up Desktop OAuth"}
                  </button>
                </div>

                {/* Desktop OAuth Client ID + Secret Setup Panel */}
                {setupOpen ? (
                  <div className="rounded-[14px] bg-[#0B1220] border border-[#9B8CFF]/45 p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold text-[#F5F8FC]">
                        Google Desktop OAuth (Permanent Auto-Refresh)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void desktop.openExternalUrl(CLOUD_CREDENTIALS_URL)
                        }
                        className="inline-flex items-center gap-1 text-[#5CDCE2] font-semibold hover:underline cursor-pointer"
                      >
                        Open Cloud Credentials
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                    <p className="text-[11px] text-[#A5B8D0] leading-relaxed">
                      Google requires a <strong className="text-[#F5F8FC]">Desktop app</strong> OAuth Client ID for native Windows loopback sign-in (Web Client IDs return <code className="font-mono text-[#FFB547]">redirect_uri_mismatch</code>). In Google Cloud Console, click <strong className="text-[#F5F8FC]">Create Credentials → OAuth client ID → Desktop app</strong> and paste the Client ID and Client Secret below (encrypted with Windows DPAPI).
                    </p>
                    {vault?.googleDesktopClientIdPreview ? (
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="text-[11px] text-[#3DDC97] font-mono">
                          Active Desktop Client ({vault.oauthSource === "custom" ? "Custom override" : "Bundled"}): {vault.googleDesktopClientIdPreview}
                        </div>
                        {vault.oauthSource === "custom" ? (
                          <button
                            type="button"
                            disabled={savingOAuth}
                            onClick={() => void handleClearCustomOAuth()}
                            className="px-2.5 py-1 rounded-[8px] text-[11px] font-semibold bg-[#FF6B7A]/15 text-[#FF6B7A] border border-[#FF6B7A]/40 hover:bg-[#FF6B7A]/25 disabled:opacity-45 cursor-pointer"
                          >
                            Reset to Bundled OAuth
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                    <input
                      type="text"
                      value={clientIdInput}
                      onChange={(e) => setClientIdInput(e.target.value)}
                      placeholder="Desktop Client ID (…apps.googleusercontent.com)"
                      className="w-full rounded-[10px] bg-[#0F1726] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3 py-2 text-xs text-[#F5F8FC] placeholder:text-[#6E84A3]"
                    />
                    <input
                      type="password"
                      value={clientSecretInput}
                      onChange={(e) => setClientSecretInput(e.target.value)}
                      placeholder="Desktop Client Secret (GOCSPX-…)"
                      className="w-full rounded-[10px] bg-[#0F1726] border border-[#22334D] focus:border-[#5CDCE2] focus:outline-none px-3 py-2 text-xs text-[#F5F8FC] placeholder:text-[#6E84A3]"
                    />
                    {setupError ? (
                      <div className="text-[#FF6B7A] font-medium">
                        {setupError}
                      </div>
                    ) : null}
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setSetupOpen(false)}
                        className="px-3 py-1.5 rounded-[10px] bg-[#152136] text-[#A5B8D0] border border-[#22334D] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingOAuth || !clientIdInput.trim()}
                        onClick={() => void handleSaveDesktopOAuthAndSignIn()}
                        className="px-3.5 py-1.5 rounded-[10px] font-bold bg-[#9B8CFF] text-[#08131A] disabled:opacity-45 cursor-pointer"
                      >
                        {savingOAuth ? "Saving…" : "Save & Sign In"}
                      </button>
                    </div>
                  </div>
                ) : null}

                {onContinueOfflineDesktop ? (
                  <div className="pt-2 border-t border-[#22334D]/80 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#6E84A3]">
                      Want to use Gemini, Right-Click Rewrite &amp; local skill sync first?
                    </span>
                    <button
                      type="button"
                      onClick={onContinueOfflineDesktop}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold bg-[#152136] text-[#A5B8D0] border border-[#22334D] hover:text-[#F5F8FC] hover:border-[#5CDCE2]/50 cursor-pointer"
                    >
                      <WifiOff className="w-3.5 h-3.5" />
                      Continue Offline (Local Windows Mode)
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <GoogleSignInButton onClick={onSignIn} disabled={isSigningIn} />
                <div className="inline-flex items-center gap-1.5 text-xs text-[#6E84A3]">
                  <Monitor className="w-3.5 h-3.5 shrink-0" />
                  <span>Windows Installer + Microsoft Store + Web Studio</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
