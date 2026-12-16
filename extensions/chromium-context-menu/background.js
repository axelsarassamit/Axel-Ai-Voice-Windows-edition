const PARENT_ID = "axel-ai-writer-root";

const ACTIONS = [
  { id: "rewrite", title: "Rewrite with Axel" },
  { id: "shorter", title: "Make shorter" },
  { id: "fix_english", title: "Fix English & grammar" },
  { id: "answer", title: "Draft reply" },
  { id: "translate", title: "Translate…" },
  { id: "custom", title: "Custom instruction…" },
];

function registerMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: PARENT_ID,
      title: "Axel AI Writer",
      contexts: ["selection"],
    });

    for (const item of ACTIONS) {
      chrome.contextMenus.create({
        id: `axel_${item.id}`,
        parentId: PARENT_ID,
        title: item.title,
        contexts: ["selection"],
      });
    }
  });
}

chrome.runtime.onInstalled.addListener(registerMenus);
chrome.runtime.onStartup.addListener(registerMenus);

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id || typeof info.menuItemId !== "string") return;
  if (!info.menuItemId.startsWith("axel_")) return;

  const action = info.menuItemId.replace(/^axel_/, "");
  const selectedText = (info.selectionText || "").trim();
  if (!selectedText) return;

  const encoded = encodeURIComponent(selectedText);
  const useClipboard = encoded.length > 1500;
  const targetUrl = useClipboard
    ? `axel-writer://rewrite?action=${encodeURIComponent(action)}&useClipboard=1`
    : `axel-writer://rewrite?action=${encodeURIComponent(action)}&text=${encoded}`;

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: async (url, text, copyFirst) => {
        if (copyFirst) {
          try {
            await navigator.clipboard.writeText(text);
          } catch {
            // Fallback to selection copy
            document.execCommand("copy");
          }
        }
        const a = document.createElement("a");
        a.href = url;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        a.remove();
      },
      args: [targetUrl, selectedText, useClipboard],
    });
  } catch {
    // Fallback for restricted pages where scripting is blocked
    chrome.tabs.create({ url: targetUrl, active: false }, (created) => {
      if (created?.id) {
        setTimeout(() => chrome.tabs.remove(created.id).catch(() => {}), 900);
      }
    });
  }
});
