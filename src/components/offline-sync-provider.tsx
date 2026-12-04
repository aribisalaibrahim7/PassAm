"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { RefreshCw, WifiOff, AlertTriangle } from "lucide-react";
import { resolveOfflineUser } from "@/lib/offline/auth-cache";
import {
  getSyncStateSnapshot,
  refreshPendingCount,
  startSyncListeners,
  subscribeSyncState,
  syncNow,
} from "@/lib/offline/sync-engine";
import {
  getOnlineStatusServerSnapshot,
  getOnlineStatusSnapshot,
  subscribeToOnlineStatus,
} from "@/utils/browser-state";

export function OfflineSyncProvider() {
  const [cachedUserId, setCachedUserId] = useState<string | undefined>(undefined);
  const syncState = useSyncExternalStore(
    subscribeSyncState,
    getSyncStateSnapshot,
    getSyncStateSnapshot
  );
  const isOnline = useSyncExternalStore(
    subscribeToOnlineStatus,
    getOnlineStatusSnapshot,
    getOnlineStatusServerSnapshot
  );

  useEffect(() => {
    void resolveOfflineUser().then((identity) => {
      if (identity) {
        setCachedUserId(identity.userId);
        void refreshPendingCount(identity.userId);
      }
    });
    const stop = startSyncListeners();
    return stop;
  }, []);

  useEffect(() => {
    if (cachedUserId) {
      void refreshPendingCount(cachedUserId);
    }
  }, [cachedUserId]);

  if (syncState.pendingCount === 0 && !syncState.needsReauth && isOnline) {
    return null;
  }

  return (
    <div className="fixed bottom-20 md:bottom-4 right-4 z-40 max-w-sm">
      <div className="glass rounded-2xl border border-border/70 px-4 py-3 shadow-xl flex items-center gap-3 text-xs">
        {!isOnline ? (
          <WifiOff size={15} className="text-amber-400 shrink-0" />
        ) : syncState.needsReauth ? (
          <AlertTriangle size={15} className="text-rose-400 shrink-0" />
        ) : (
          <RefreshCw
            size={15}
            className={`text-primary shrink-0 ${syncState.isSyncing ? "animate-spin" : ""}`}
          />
        )}

        <div className="min-w-0 flex-1">
          {syncState.needsReauth ? (
            <p className="font-semibold text-rose-400">
              Session expired.{" "}
              <Link href="/login" className="underline font-bold">
                Sign in
              </Link>{" "}
              to sync {syncState.pendingCount} attempt(s).
            </p>
          ) : syncState.isSyncing ? (
            <p className="font-semibold text-foreground">
              Syncing {syncState.pendingCount} queued attempt(s)…
            </p>
          ) : syncState.pendingCount > 0 ? (
            <p className="font-semibold text-foreground">
              {syncState.pendingCount} attempt(s) saved on device
              {!isOnline ? " · Waiting for connection" : ""}
            </p>
          ) : (
            <p className="font-semibold text-amber-400">
              Offline mode · Saved packs available
            </p>
          )}
        </div>

        {isOnline && syncState.pendingCount > 0 && !syncState.isSyncing && !syncState.needsReauth && (
          <button
            type="button"
            onClick={() => void syncNow(true)}
            className="px-2.5 py-1 rounded-lg bg-primary text-primary-foreground font-bold text-[11px] hover:opacity-90 cursor-pointer shrink-0"
          >
            Sync now
          </button>
        )}
      </div>
    </div>
  );
}
