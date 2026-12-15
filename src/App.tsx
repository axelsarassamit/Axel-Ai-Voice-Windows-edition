import React, { useCallback, useRef, useState } from "react";
import { Home, PenLine, Settings, Sparkles } from "lucide-react";
import {
  loadCustomVoices,
  loadSettings,
  type AppSettings,
} from "./lib/storage";
import type { VoicePack } from "./lib/voicePack";
import { AxelLogo, LicensingModal, ToastBanner } from "./components/UiPrimitives";
import { HomeView } from "./components/HomeView";
import { WriterView } from "./components/WriterView";
import { VoiceStudioView } from "./components/VoiceStudioView";
import { SettingsView } from "./components/SettingsView";

type TabId = "home" | "writer" | "voice" | "settings";

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [customVoices, setCustomVoices] = useState<VoicePack[]>(() =>
    loadCustomVoices()
  );
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [licensingOpen, setLicensingOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "home", label: "Home", icon: <Home className="w-4 h-4" /> },
    { id: "writer", label: "Writer", icon: <PenLine className="w-4 h-4" /> },
    {
      id: "voice",
      label: "Voice Studio",
      icon: <Sparkles className="w-4 h-4" />,
    },
    {
      id: "settings",
      label: "Settings",
      icon: <Settings className="w-4 h-4" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[#070B12] text-[#F5F8FC] flex flex-col">
      {/* Top Studio Bar */}
      <header className="sticky top-0 z-30 bg-[#05080E]/90 backdrop-blur-md border-b border-[#22334D]/80">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveTab("home")}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <div className="w-7 h-7 rounded-lg overflow-hidden border border-[#22334D] bg-[#070B12] shrink-0">
              <AxelLogo className="w-full h-full" />
            </div>
            <span className="font-bold text-sm sm:text-[15px] tracking-tight text-[#F5F8FC]">
              Axel AI Writer
            </span>
          </button>

          <nav className="flex items-center gap-1" aria-label="Main navigation">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? item.id === "voice"
                        ? "bg-[#9B8CFF] text-[#08131A]"
                        : "bg-[#5CDCE2] text-[#08131A]"
                      : "text-[#A5B8D0] hover:text-[#F5F8FC] hover:bg-[#152136]"
                  }`}
                >
                  {item.icon}
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-5 pb-12">
        {activeTab === "home" ? (
          <HomeView
            settings={settings}
            customVoices={customVoices}
            onOpenWriter={() => setActiveTab("writer")}
            onOpenScreenshotFile={(file) => {
              setPendingImageFile(file);
              setActiveTab("writer");
            }}
            onOpenVoiceStudio={() => setActiveTab("voice")}
            onOpenSettings={() => setActiveTab("settings")}
            onOpenLicensing={() => setLicensingOpen(true)}
          />
        ) : null}

        {activeTab === "writer" ? (
          <WriterView
            settings={settings}
            customVoices={customVoices}
            pendingImageFile={pendingImageFile}
            onConsumePendingImage={() => setPendingImageFile(null)}
            onSettingsChange={setSettings}
            onOpenVoiceStudio={() => setActiveTab("voice")}
            onNotify={notify}
          />
        ) : null}

        {activeTab === "voice" ? (
          <VoiceStudioView
            settings={settings}
            customVoices={customVoices}
            onSettingsChange={setSettings}
            onCustomVoicesChange={setCustomVoices}
            onNotify={notify}
          />
        ) : null}

        {activeTab === "settings" ? (
          <SettingsView
            settings={settings}
            customVoices={customVoices}
            onSettingsChange={setSettings}
            onOpenVoiceStudio={() => setActiveTab("voice")}
            onOpenLicensing={() => setLicensingOpen(true)}
            onNotify={notify}
          />
        ) : null}
      </main>

      <LicensingModal
        open={licensingOpen}
        onClose={() => setLicensingOpen(false)}
      />
      <ToastBanner message={toast} />
    </div>
  );
}

export default App;
