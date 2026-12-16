import React, { useState } from "react";
import { Download, Monitor, WifiOff, X } from "lucide-react";
import { useOnlineStatus, usePWAInstall } from "../hooks/usePWAInstall";

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-[#152136] text-[#5CDCE2] border border-[#5CDCE2]/45 hover:bg-[#5CDCE2]/15 transition-colors cursor-pointer"
            : "inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-[14px] text-xs font-bold bg-[#5CDCE2]/15 text-[#5CDCE2] border border-[#5CDCE2]/60 hover:bg-[#5CDCE2]/25 transition-colors cursor-pointer"
        }
        title="Install Axel AI Writer as a standalone Windows desktop app"
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5" />
        ) : (
          <Monitor className="w-3.5 h-3.5" />
        )}
        <span>{compact ? "Install" : "Install Windows Desktop App"}</span>
      </button>

      {showGuide ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-[18px] bg-[#0F1726] border border-[#22334D] p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#F5F8FC]">
                {isIOS
                  ? "Install on iPhone / iPad"
                  : "Install as a Windows Desktop App"}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-[#A5B8D0] hover:text-[#F5F8FC] hover:bg-[#152136] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-sm text-[#A5B8D0] space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  Tap the <strong className="text-[#F5F8FC]">Share</strong>{" "}
                  button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap{" "}
                  <strong className="text-[#F5F8FC]">Add to Home Screen</strong>.
                </li>
              </ol>
            ) : (
              <div className="space-y-2.5 text-sm text-[#A5B8D0] leading-relaxed">
                <p>
                  Open this app directly in{" "}
                  <strong className="text-[#F5F8FC]">Microsoft Edge</strong> or{" "}
                  <strong className="text-[#F5F8FC]">Google Chrome</strong> on
                  Windows:
                </p>
                <ol className="space-y-1.5 list-decimal list-inside text-xs sm:text-sm">
                  <li>
                    Click the{" "}
                    <strong className="text-[#F5F8FC]">Install App</strong> icon
                    in the right side of the address bar (or Menu &rarr;{" "}
                    <strong className="text-[#F5F8FC]">
                      Apps &rarr; Install this site as an app
                    </strong>
                    ).
                  </li>
                  <li>
                    Pin <strong className="text-[#F5F8FC]">Axel Writer</strong>{" "}
                    to your Windows Taskbar or Start Menu so it runs in its own
                    standalone window.
                  </li>
                  <li>
                    Sign in with the same Google account on Windows and Android
                    to share your settings and voices via Google Drive.
                  </li>
                </ol>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 rounded-[12px] text-xs font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/60 cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-full bg-[#FFB547] text-[#08131A] px-3.5 py-1.5 text-xs font-bold shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      Offline Mode — Cached settings active
    </div>
  );
}
