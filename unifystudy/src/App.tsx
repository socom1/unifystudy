import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import AppLayout from "./layout/AppLayout";

import { AuthProvider } from "./context/AuthContext";
import { UIProvider } from "./context/UIContext";
import { NotificationProvider } from "./context/NotificationContext";
import { GamificationProvider } from "./context/GamificationContext";
import ErrorBoundary from "./components/common/ErrorBoundary";

import NotificationManager from "./components/notifications/NotificationManager";

import { Toaster } from "sonner";

// Boot the offline sync engine before the app mounts: this drains any
// writes that were queued during a previous offline session and starts
// monitoring connectivity.
import { startSyncEngine } from "@/services/offline";
void startSyncEngine();

// Pipe uncaught promise rejections into Sentry with an explicit handler.
// (The Sentry SDK installs its own too; ours adds a dev console log so
// silent rejections are visible during local testing.)
import { installGlobalErrorReporting } from "@/services/telemetry";
installGlobalErrorReporting();

function App() {
  return (
    <Router>
      <ErrorBoundary>
        <AuthProvider>
          <NotificationProvider>
            <GamificationProvider>
              <UIProvider>
                <NotificationManager />
                <AppLayout />
                <Toaster richColors position="bottom-right" />
              </UIProvider>
            </GamificationProvider>
          </NotificationProvider>
        </AuthProvider>
      </ErrorBoundary>
    </Router>
  );
}

export default App;
