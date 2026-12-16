import React from "react";
import { Cloud, FolderSync, Monitor, ShieldCheck } from "lucide-react";
import { AxelLogo } from "./UiPrimitives";
import { PWAInstallButton } from "./PWAInstallButton";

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
  isSigningIn,
  notice,
}: {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}) {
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

          <div className="relative p-6 sm:p-8 space-y-6">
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
              <PWAInstallButton compact />
            </div>

            <div className="space-y-2">
              <h2 className="text-lg font-bold text-[#F5F8FC]">
                Connect your Google account for Drive Sync &amp; Voice Training
              </h2>
              <p className="text-sm text-[#A5B8D0] leading-relaxed">
                Sign in with Google so Axel AI Writer can sync your settings and
                trained Voice Packs via your personal{" "}
                <strong className="text-[#F5F8FC]">Google Drive</strong> and
                optionally import your own Sent emails from{" "}
                <strong className="text-[#F5F8FC]">Gmail</strong> (read-only) to
                train your voice.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-[14px] bg-[#0B1220]/90 border border-[#22334D] p-3 space-y-1.5">
                <Cloud className="w-4 h-4 text-[#5CDCE2]" />
                <div className="font-bold text-[#F5F8FC]">Your Own Drive</div>
                <p className="text-[#A5B8D0] leading-relaxed">
                  Stores one portable file in{" "}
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
              <div className="rounded-[12px] bg-[#FF6B7A]/15 border border-[#FF6B7A]/50 px-3.5 py-2.5 text-xs text-[#FF6B7A] font-medium">
                {notice}
              </div>
            ) : null}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <GoogleSignInButton onClick={onSignIn} disabled={isSigningIn} />
              <div className="inline-flex items-center gap-1.5 text-xs text-[#6E84A3]">
                <Monitor className="w-3.5 h-3.5 shrink-0" />
                <span>Windows standalone .exe + live browser Studio</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
