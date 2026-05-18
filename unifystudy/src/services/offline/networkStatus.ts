// Network status detector. Combines navigator.onLine with Firebase's
// .info/connected node for true RTDB reachability.

import { onValue, ref } from "firebase/database";
import { db } from "@/services/firebaseConfig";

type Listener = (online: boolean) => void;

let browserOnline: boolean = typeof navigator !== "undefined" ? navigator.onLine : true;
let firebaseConnected: boolean = true;
const listeners = new Set<Listener>();

function currentOnline(): boolean {
  return browserOnline && firebaseConnected;
}

function emit() {
  const v = currentOnline();
  for (const l of listeners) {
    try {
      l(v);
    } catch (err) {
      console.error("[offline] listener error", err);
    }
  }
}

let started = false;

export function startNetworkMonitor() {
  if (started) return;
  started = true;

  if (typeof window !== "undefined") {
    window.addEventListener("online", () => {
      browserOnline = true;
      emit();
    });
    window.addEventListener("offline", () => {
      browserOnline = false;
      emit();
    });
  }

  try {
    const connectedRef = ref(db, ".info/connected");
    onValue(connectedRef, (snap) => {
      const v = !!snap.val();
      if (v !== firebaseConnected) {
        firebaseConnected = v;
        emit();
      }
    });
  } catch (err) {
    console.warn("[offline] could not subscribe to .info/connected", err);
  }
}

export function isOnline(): boolean {
  return currentOnline();
}

export function subscribeOnline(listener: Listener): () => void {
  listeners.add(listener);
  // Fire once with the current value so subscribers initialise correctly.
  queueMicrotask(() => listener(currentOnline()));
  return () => listeners.delete(listener);
}
