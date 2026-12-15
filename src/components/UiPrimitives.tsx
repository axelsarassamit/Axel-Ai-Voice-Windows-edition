import React, { useEffect, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import type { SelectOption } from "../lib/storage";
import { fetchLicensingDocs } from "../lib/apiClient";

export function AxelLogo({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 108 108"
      className={className}
      aria-label="Axel AI Writer logo"
    >
      <path fill="#070C14" d="M0,0h108v108h-108z" />
      <path fill="#0E1A2B" d="M0,74 L108,24 L108,108 L0,108 Z" />
      <path
        fill="#5CDCE2"
        d="M52.5,19 L25,74 L38,74 L43,63 L54,63 L54,55 L46.5,55 L52.5,39 Z"
      />
      <path
        fill="#5CDCE2"
        d="M55.5,19 L83,74 L70,74 L65,63 L54,63 L54,55 L61.5,55 L55.5,39 Z"
      />
      <path
        fill="#9B8CFF"
        d="M28,83 h12 a2,2 0 0 1 0,4 h-12 a2,2 0 0 1 0,-4 z"
      />
      <path
        fill="#FFFFFF"
        d="M45,82 h18 a3,3 0 0 1 0,6 h-18 a3,3 0 0 1 0,-6 z"
      />
      <path
        fill="#9B8CFF"
        d="M68,83 h12 a2,2 0 0 1 0,4 h-12 a2,2 0 0 1 0,-4 z"
      />
    </svg>
  );
}

export function SelectorButton({
  label,
  title,
  subtitle,
  onClick,
}: {
  label: string;
  title: string;
  subtitle?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full text-left flex items-center justify-between gap-2 px-3.5 py-3 rounded-[14px] bg-[#0B1220] border border-[#22334D] hover:border-[#5CDCE2]/60 transition-colors cursor-pointer"
    >
      <div className="min-w-0">
        <div className="text-[11px] font-bold tracking-[0.11em] uppercase text-[#6E84A3]">
          {label}
        </div>
        <div className="text-[15px] font-bold text-[#F5F8FC] truncate mt-0.5">
          {title}
        </div>
        {subtitle ? (
          <div className="text-xs text-[#A5B8D0] truncate mt-0.5">{subtitle}</div>
        ) : null}
      </div>
      <ChevronDown className="w-4 h-4 text-[#5CDCE2] shrink-0" />
    </button>
  );
}

export function ChoiceModal({
  open,
  title,
  options,
  selectedId,
  extraActionLabel,
  onExtraAction,
  onSelect,
  onClose,
}: {
  open: boolean;
  title: string;
  options: SelectOption[];
  selectedId: string;
  extraActionLabel?: string;
  onExtraAction?: () => void;
  onSelect: (option: SelectOption) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[82vh] flex flex-col rounded-[18px] bg-[#0F1726] border border-[#22334D] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3.5">
          <h2 className="text-lg font-bold text-[#F5F8FC]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#A5B8D0] hover:text-[#F5F8FC] hover:bg-[#152136] transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto space-y-2 pr-0.5">
          {options.map((opt) => {
            const active = opt.id === selectedId;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onSelect(opt);
                  onClose();
                }}
                className={`w-full text-left flex items-center justify-between gap-3 px-3.5 py-3 rounded-[12px] border transition-colors cursor-pointer ${
                  active
                    ? "bg-[#5CDCE2]/15 border-[#5CDCE2]"
                    : "bg-[#152136] border-[#22334D] hover:border-[#5CDCE2]/50"
                }`}
              >
                <div className="min-w-0">
                  <div
                    className={`text-[15px] font-bold ${
                      active ? "text-[#5CDCE2]" : "text-[#F5F8FC]"
                    }`}
                  >
                    {opt.title}
                  </div>
                  {opt.subtitle ? (
                    <div className="text-xs text-[#A5B8D0] mt-0.5">
                      {opt.subtitle}
                    </div>
                  ) : null}
                </div>
                {active ? (
                  <Check className="w-4 h-4 text-[#5CDCE2] shrink-0" />
                ) : null}
              </button>
            );
          })}
        </div>

        {extraActionLabel && onExtraAction ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              onExtraAction();
            }}
            className="mt-3 w-full py-2.5 px-4 rounded-[14px] text-[13px] font-bold bg-[#9B8CFF]/15 text-[#9B8CFF] border border-[#9B8CFF] hover:bg-[#9B8CFF]/25 transition-colors cursor-pointer"
          >
            {extraActionLabel}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  destructive = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-[18px] bg-[#0F1726] border border-[#22334D] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-lg font-bold text-[#F5F8FC]">{title}</h3>
        <p className="text-sm text-[#A5B8D0] mt-2 leading-relaxed">{message}</p>
        <div className="flex items-center justify-end gap-2 mt-5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-[12px] text-sm font-semibold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`px-4 py-2 rounded-[12px] text-sm font-bold cursor-pointer ${
              destructive
                ? "bg-[#FF6B7A]/20 text-[#FF6B7A] border border-[#FF6B7A]"
                : "bg-[#FFB547] text-[#08131A]"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function LicensingModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [content, setContent] = useState<string>("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || content) return;
    setLoading(true);
    fetchLicensingDocs()
      .then(({ eula, notices }) => {
        setContent(`${eula}\n\n---\n\n${notices}`.trim());
      })
      .finally(() => setLoading(false));
  }, [open, content]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[82vh] flex flex-col rounded-[18px] bg-[#0F1726] border border-[#22334D] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold text-[#F5F8FC]">
            Licensing &amp; Notices
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#A5B8D0] hover:text-[#F5F8FC] hover:bg-[#152136] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto rounded-[12px] bg-[#0B1220] border border-[#22334D] p-4 text-xs text-[#A5B8D0] whitespace-pre-wrap leading-relaxed font-mono">
          {loading ? "Loading licensing documents…" : content}
        </div>
        <div className="flex justify-end mt-4">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-[12px] text-sm font-bold bg-[#152136] text-[#F5F8FC] border border-[#22334D] hover:border-[#5CDCE2]/50 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function ToastBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-[14px] bg-[#152136] border border-[#5CDCE2]/60 text-[#F5F8FC] text-sm font-medium shadow-2xl pointer-events-none">
      {message}
    </div>
  );
}
