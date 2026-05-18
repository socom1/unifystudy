import { useEffect, useState } from "react";
import { isOnline, subscribeOnline } from "@/services/offline/networkStatus";

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState<boolean>(() => isOnline());
  useEffect(() => subscribeOnline(setOnline), []);
  return online;
}
