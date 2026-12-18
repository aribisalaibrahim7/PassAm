"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const emptySubscribe = () => () => {};

function subscribeStandalone(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function getStandaloneSnapshot() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function getIosSafariSnapshot() {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua);
  return isIos && isSafari;
}

export function PWAInstallButton({
  collapsed = false,
  variant = "sidebar",
}: {
  collapsed?: boolean;
  variant?: "sidebar" | "drawer";
}) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installedDuringSession, setInstalledDuringSession] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  const isStandalone = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneSnapshot,
    () => false
  );
  const isIosSafari = useSyncExternalStore(
    emptySubscribe,
    getIosSafariSnapshot,
    () => false
  );

  useEffect(() => {
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setInstalledDuringSession(true);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  if (isStandalone || installedDuringSession) return null;
  if (!deferredPrompt && !isIosSafari) return null;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setInstalledDuringSession(true);
      }
      setDeferredPrompt(null);
      return;
    }

    if (isIosSafari) {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      {variant === "drawer" ? (
        <button
          type="button"
          onClick={handleInstallClick}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/15 px-4 py-3 text-sm font-bold text-primary transition-colors hover:bg-primary/25 cursor-pointer"
        >
          <Download size={16} />
          <span>Install PassAm App</span>
        </button>
      ) : (
        <div className={collapsed ? "mx-3 mb-3 flex justify-center" : "mx-4 mb-3"}>
          <button
            type="button"
            onClick={handleInstallClick}
            title="Install PassAm App"
            aria-label="Install PassAm App"
            className={`flex items-center justify-center rounded-xl border border-primary/30 bg-primary/15 text-primary transition-colors hover:bg-primary/25 cursor-pointer ${
              collapsed ? "h-10 w-10" : "w-full gap-2 px-3 py-2.5 text-xs font-bold"
            }`}
          >
            <Download size={15} />
            {!collapsed && <span>Install PassAm App</span>}
          </button>
        </div>
      )}

      {showIosGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-border bg-card p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="ios-install-title" className="text-base font-extrabold text-foreground">
                  Install PassAm on iOS
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Keep quizzes and study packs ready offline.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => setShowIosGuide(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-foreground/10 hover:text-foreground cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <ol className="mt-4 space-y-2.5 text-sm text-foreground">
              <li className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                  1
                </span>
                <span>
                  Tap the Safari <Share size={14} className="inline mx-0.5 text-primary" /> <strong>Share</strong> button.
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                  2
                </span>
                <span>
                  Choose <strong>Add to Home Screen</strong>.
                </span>
              </li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}
