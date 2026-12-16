import React, { useEffect, useRef, useState } from "react";
import {
  CheckCheck,
  Copy,
  Globe,
  MessageSquareReply,
  Minimize2,
  PenLine,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";

export interface InlineEditableSelection {
  element: HTMLTextAreaElement | HTMLInputElement;
  start: number;
  end: number;
}

export interface ContextMenuActionPayload {
  text: string;
  action: string;
  autoRun: boolean;
  editableSelection: InlineEditableSelection | null;
}

interface MenuState {
  x: number;
  y: number;
  text: string;
  editableSelection: InlineEditableSelection | null;
}

const MENU_ACTIONS: Array<{
  id: string;
  label: string;
  hint: string;
  autoRun: boolean;
  icon: React.ReactNode;
}> = [
  {
    id: "rewrite",
    label: "Rewrite with Axel",
    hint: "Instant",
    autoRun: true,
    icon: <Sparkles className="w-3.5 h-3.5 text-[#5CDCE2]" />,
  },
  {
    id: "shorter",
    label: "Make shorter",
    hint: "Instant",
    autoRun: true,
    icon: <Minimize2 className="w-3.5 h-3.5 text-[#5CDCE2]" />,
  },
  {
    id: "fix_english",
    label: "Fix English & grammar",
    hint: "Instant",
    autoRun: true,
    icon: <CheckCheck className="w-3.5 h-3.5 text-[#3DDC97]" />,
  },
  {
    id: "answer",
    label: "Draft reply",
    hint: "Instant",
    autoRun: true,
    icon: <MessageSquareReply className="w-3.5 h-3.5 text-[#9B8CFF]" />,
  },
  {
    id: "translate",
    label: "Translate…",
    hint: "Pick language",
    autoRun: false,
    icon: <Globe className="w-3.5 h-3.5 text-[#A5B8D0]" />,
  },
  {
    id: "custom",
    label: "Custom instruction…",
    hint: "Prompt",
    autoRun: false,
    icon: <SlidersHorizontal className="w-3.5 h-3.5 text-[#A5B8D0]" />,
  },
];

function extractSelectionFromTarget(target: EventTarget | null): {
  text: string;
  editableSelection: InlineEditableSelection | null;
} {
  if (
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement &&
      ["text", "search", "url", "email"].includes(target.type))
  ) {
    const start = target.selectionStart ?? 0;
    const end = target.selectionEnd ?? 0;
    if (end > start) {
      return {
        text: target.value.slice(start, end),
        editableSelection: { element: target, start, end },
      };
    }
  }

  const active = document.activeElement;
  if (
    active instanceof HTMLTextAreaElement ||
    (active instanceof HTMLInputElement &&
      ["text", "search", "url", "email"].includes(active.type))
  ) {
    const start = active.selectionStart ?? 0;
    const end = active.selectionEnd ?? 0;
    if (end > start) {
      return {
        text: active.value.slice(start, end),
        editableSelection: { element: active, start, end },
      };
    }
  }

  const sel = window.getSelection()?.toString() || "";
  return { text: sel, editableSelection: null };
}

/**
 * Replaces a previously captured slice inside a React-controlled input or textarea safely.
 */
export function applyInlineSelectionReplacement(
  editable: InlineEditableSelection,
  replacement: string
): boolean {
  const { element, start, end } = editable;
  if (!document.contains(element) || element.readOnly || element.disabled) {
    return false;
  }
  const current = element.value;
  const nextValue = current.slice(0, start) + replacement + current.slice(end);

  const proto =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;

  if (setter) {
    setter.call(element, nextValue);
  } else {
    element.value = nextValue;
  }

  element.focus();
  element.setSelectionRange(start, start + replacement.length);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

export function TextContextMenu({
  onSelectAction,
  onOpenInWriter,
  onNotify,
}: {
  onSelectAction: (payload: ContextMenuActionPayload) => void;
  onOpenInWriter: (text: string) => void;
  onNotify: (msg: string) => void;
}) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      // Allow Shift+Right-Click to access the default OS/browser menu anytime
      if (e.shiftKey) return;

      const { text, editableSelection } = extractSelectionFromTarget(e.target);
      const clean = text.trim();
      if (!clean) {
        setMenu(null);
        return;
      }

      e.preventDefault();

      const menuWidth = 256;
      const menuHeight = 318;
      const padding = 12;
      const x = Math.min(
        Math.max(padding, e.clientX),
        window.innerWidth - menuWidth - padding
      );
      const y = Math.min(
        Math.max(padding, e.clientY),
        window.innerHeight - menuHeight - padding
      );

      setMenu({ x, y, text: clean, editableSelection });
    };

    const handleClose = (e: Event) => {
      if (
        e instanceof MouseEvent &&
        menuRef.current &&
        menuRef.current.contains(e.target as Node)
      ) {
        return;
      }
      setMenu(null);
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
    };

    window.addEventListener("contextmenu", handleContextMenu);
    window.addEventListener("mousedown", handleClose);
    window.addEventListener("scroll", handleClose, true);
    window.addEventListener("resize", handleClose);
    window.addEventListener("keydown", handleKey);

    return () => {
      window.removeEventListener("contextmenu", handleContextMenu);
      window.removeEventListener("mousedown", handleClose);
      window.removeEventListener("scroll", handleClose, true);
      window.removeEventListener("resize", handleClose);
      window.removeEventListener("keydown", handleKey);
    };
  }, []);

  if (!menu) return null;

  const previewSnippet =
    menu.text.length > 44 ? `${menu.text.slice(0, 44)}…` : menu.text;

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Axel AI Writer text actions"
      style={{ left: `${menu.x}px`, top: `${menu.y}px` }}
      className="fixed z-[70] w-64 rounded-[14px] bg-[#0F1726] border border-[#5CDCE2]/45 shadow-2xl overflow-hidden py-1.5 select-none"
    >
      <div className="px-3 py-1.5 border-b border-[#22334D] mb-1">
        <div className="text-[11px] font-bold tracking-[0.09em] uppercase text-[#5CDCE2]">
          Axel AI Writer
        </div>
        <div className="text-[11px] text-[#6E84A3] truncate mt-0.5">
          &ldquo;{previewSnippet}&rdquo;
        </div>
      </div>

      {MENU_ACTIONS.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          onClick={() => {
            const payload: ContextMenuActionPayload = {
              text: menu.text,
              action: item.id,
              autoRun: item.autoRun,
              editableSelection: menu.editableSelection,
            };
            setMenu(null);
            onSelectAction(payload);
          }}
          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs text-[#F5F8FC] hover:bg-[#152136] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 font-medium whitespace-nowrap">
            {item.icon}
            {item.label}
          </span>
          <span className="text-[10px] text-[#6E84A3] font-mono shrink-0">
            {item.hint}
          </span>
        </button>
      ))}

      <div className="my-1 border-t border-[#22334D]" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          const text = menu.text;
          setMenu(null);
          onOpenInWriter(text);
        }}
        className="w-full px-3 py-2 flex items-center gap-2 text-left text-xs text-[#A5B8D0] hover:text-[#F5F8FC] hover:bg-[#152136] transition-colors cursor-pointer"
      >
        <PenLine className="w-3.5 h-3.5" />
        Open in Full Writer
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={async () => {
          const text = menu.text;
          setMenu(null);
          await navigator.clipboard.writeText(text).catch(() => {});
          onNotify("Copied selected text");
        }}
        className="w-full px-3 py-2 flex items-center gap-2 text-left text-xs text-[#A5B8D0] hover:text-[#F5F8FC] hover:bg-[#152136] transition-colors cursor-pointer"
      >
        <Copy className="w-3.5 h-3.5" />
        Copy selection
      </button>
    </div>
  );
}
