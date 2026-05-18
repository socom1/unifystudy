// @ts-nocheck
import React, { useEffect, useRef } from "react";
import { WifiOff, RefreshCw, CheckCircle2, CloudOff } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useSyncStatus } from "@/hooks/useSyncStatus";

// Surfaces three states to the user:
//   • Offline   — red badge, work is being saved locally
//   • Syncing   — neutral badge with pending count, flushing to Firebase
//   • Saved     — brief green confirmation when the queue drains
//
// Also raises a toast on offline→online transition once the queue is
// empty, so users get an explicit "your changes are saved" confirmation.

const OfflineIndicator = () => {
  const online = useOnlineStatus();
  const status = useSyncStatus();
  const wasOfflineRef = useRef(false);
  const lastPendingRef = useRef(status.pendingCount);

  useEffect(() => {
    if (!online) {
      wasOfflineRef.current = true;
    }
  }, [online]);

  useEffect(() => {
    const prev = lastPendingRef.current;
    lastPendingRef.current = status.pendingCount;
    if (online && wasOfflineRef.current && prev > 0 && status.pendingCount === 0) {
      wasOfflineRef.current = false;
      toast.success("All changes synced", { duration: 2200 });
    }
  }, [status.pendingCount, online]);

  const offline = !online;
  const syncing = online && (status.state === "syncing" || status.pendingCount > 0);
  const visible = offline || syncing;

  if (!visible) return null;

  const label = offline
    ? status.pendingCount > 0
      ? `Offline — ${status.pendingCount} change${status.pendingCount === 1 ? "" : "s"} pending`
      : "You are offline. Changes will sync when connected."
    : `Syncing${status.pendingCount > 0 ? ` ${status.pendingCount}…` : "…"}`;

  const Icon = offline ? WifiOff : RefreshCw;
  const background = offline ? "#a70800ff" : "#1f3a8a";

  return (
    <AnimatePresence>
      <motion.div
        key={offline ? "offline" : "sync"}
        initial={{ y: -50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: -50, opacity: 0 }}
        style={{
          position: "fixed",
          top: "20px",
          left: "50%",
          transform: "translateX(-50%)",
          background,
          color: "white",
          padding: "8px 16px",
          borderRadius: "20px",
          display: "flex",
          alignItems: "center",
          gap: "8px",
          zIndex: 9999,
          boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
          fontSize: "14px",
          fontWeight: 500,
        }}
        role="status"
        aria-live="polite"
      >
        <Icon
          size={16}
          style={syncing ? { animation: "offline-spin 1s linear infinite" } : undefined}
        />
        <span>{label}</span>
        <style>{`@keyframes offline-spin { from { transform: rotate(0); } to { transform: rotate(360deg); } }`}</style>
      </motion.div>
    </AnimatePresence>
  );
};

export default OfflineIndicator;
