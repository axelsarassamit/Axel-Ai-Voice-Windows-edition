import React, { useEffect, useState } from "react";
import { Copy, Minus, Square, X } from "lucide-react";
import { getDesktopBridge } from "../lib/desktopBridge";
import { AxelLogo } from "./UiPrimitives";

export function DesktopTitleBar({ hotkey }: { hotkey: string }) {
  const desktop = getDesktopBridge();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!desktop) return;
    let mounted = true;
    void desktop.isWindowMaximized().then((v) => {
      if (mounted) setMaximized(v);
    });
    const unsubscribe = desktop.onWindowMaximizedChange((v) => setMaximized(v));
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [desktop]);

  if (!desktop) return null;

  return (
    <div className="h-9 bg-[#05080E] border-b border-[#22334D]/80 flex items-center justify-between select-none drag-region shrink-0">
      <div className="flex items-center gap-2 pl-3 min-w-0">
        <div className="w-4 h-4 rounded overflow-hidden border border-[#22334D] shrink-0">
          <AxelLogo className="w-full h-full" />
        </div>
        <span className="text-xs font-semibold text-[#A5B8D0] truncate">
          Axel AI Writer
        </span>
        <span className="text-[11px] text-[#6E84A3] font-mono hidden sm:inline">
          · Global Hotkey {hotkey.replace("CommandOrControl", "Ctrl")}
        </span>
      </div>

      <div className="flex items-center h-full no-drag">
        <button
          type="button"
          onClick={() => void desktop.minimizeWindow()}
          aria-label="Minimize window"
          className="h-full w-11 inline-flex items-center justify-center text-[#A5B8D0] hover:bg-[#152136] hover:text-[#F5F8FC] transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() =>
            void desktop.toggleMaximizeWindow().then((v) => setMaximized(v))
          }
          aria-label={maximized ? "Restore window" : "Maximize window"}
          className="h-full w-11 inline-flex items-center justify-center text-[#A5B8D0] hover:bg-[#152136] hover:text-[#F5F8FC] transition-colors cursor-pointer"
        >
          {maximized ? (
            <Copy className="w-3 h-3" />
          ) : (
            <Square className="w-3 h-3" />
          )}
        </button>
        <button
          type="button"
          onClick={() => void desktop.closeWindow()}
          aria-label="Close window"
          className="h-full w-11 inline-flex items-center justify-center text-[#A5B8D0] hover:bg-[#FF6B7A] hover:text-[#08131A] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
