import { useEffect, useState } from "react";
import { getSyncStatus, subscribeSyncStatus } from "@/services/offline/syncEngine";
import type { SyncStatus } from "@/services/offline/types";

export function useSyncStatus(): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>(() => getSyncStatus());
  useEffect(() => subscribeSyncStatus(setStatus), []);
  return status;
}
