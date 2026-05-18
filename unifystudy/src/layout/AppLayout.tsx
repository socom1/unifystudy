import React, { useState, useEffect, Suspense } from "react";
import { Routes, Route, useLocation, Navigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";

// import InvitationModal from "@/features/collaboration/InvitationModal";

const Dashboard = React.lazy(() => import("@/features/dashboard/Dashboard"));
const SignUp = React.lazy(() => import("@/features/auth/signUp/SignUp"));
const DesktopAuth = React.lazy(() => import("@/features/auth/DesktopAuth"));
const Profile = React.lazy(() => import("@/features/profile/Profile"));
const ResetPassword = React.lazy(() => import("@/features/auth/passwordreset/ResetPassword"));
const TodoPage = React.lazy(() => import("@/features/todo/TodoPage"));
const Pomodoro = React.lazy(() => import("@/features/pomodoro/Pomodoro"));
const MyTimetable = React.lazy(() => import("@/features/calendar/MyTimetable"));
const GlobalPlayer = React.lazy(() => import("@/components/global/GlobalPlayer"));
const StickyWall = React.lazy(() => import("@/features/notes/StickyWall"));
const Grades = React.lazy(() => import("@/features/grades/Grades"));
const Leaderboard = React.lazy(() => import("@/features/leaderboard/Leaderboard"));
const Shop = React.lazy(() => import("@/features/shop/Shop"));
const MindMap = React.lazy(() => import("@/features/mindmap/MindMap"));
const ResourceLibrary = React.lazy(() => import("@/features/resources/ResourceLibrary"));
const YearlyCalendar = React.lazy(() => import("@/features/calendar/YearlyCalendar"));
// const Workspace = React.lazy(() => import("@/features/collaboration/Workspace"));

const Chat = React.lazy(() => import("@/features/chat/Chat"));
const Nova = React.lazy(() => import("@/features/nova/Nova"));
const Flashcards = React.lazy(() => import("@/features/flashcards/Flashcards"));
const Analytics = React.lazy(() => import("@/features/analytics/Analytics"));
const HabitTracker = React.lazy(() => import("@/features/habits/HabitTracker"));
const SettingsPage = React.lazy(() => import("@/features/settings/SettingsPage"));
const PrivacyPolicy = React.lazy(() => import("@/features/legal/PrivacyPolicy"));
const TermsOfService = React.lazy(() => import("@/features/legal/TermsOfService"));

const FocusMode = React.lazy(() => import("@/features/focus/FocusMode"));
const DailyStandup = React.lazy(() => import("@/features/standup/DailyStandup"));
const OfflineIndicator = React.lazy(() => import("@/components/offline/OfflineIndicator"));
const UpdateNotification = React.lazy(() => import("@/features/update/UpdateNotification"));
const NotFoundPage = React.lazy(() => import("@/features/NotFound/NotFoundPage"));
import { TimerProvider } from "@/features/pomodoro/TimerContext";
import TimerWidget from "@/features/pomodoro/TimerWidget";
import CommandPalette from "@/components/navigation/CommandPalette";
import Sidebar from "@/layout/Sidebar";
import AuthWrapper from "@/features/auth/signUp/AuthWrapper";
import PageLoader from "@/components/ui/PageLoader";
import NotificationManager from "@/features/notifications/NotificationManager";
import PatchNotesModal from "@/components/PatchNotesModal/PatchNotesModal";
import { getLatestReleaseNote } from "@/data/releaseNotes";
import UserProfileModal from "@/features/profile/UserProfileModal";
import ErrorBoundary from "@/components/common/ErrorBoundary";


import { auth, db } from "@/services/firebaseConfig";

import { ref, onValue } from "@/services/offline/safeDatabase";
import { useAuth } from "@/context/AuthContext";
import { useUI } from "@/context/UIContext";

const AppLayout = () => {
  const { user, loading, setUser } = useAuth();
  
  const {
    isNavCollapsed,
    setIsNavCollapsed, // Use setter from context
    focusModeActive,
    setFocusModeActive,
    showCommandPalette,
    setShowCommandPalette,
    showMusicPlayer
  } = useUI();

  const location = useLocation();

  const [showStandup, setShowStandup] = useState(true);
  const [showPatchNotes, setShowPatchNotes] = useState(false);
  const [iconSet, setIconSet] = useState("default"); // Local state for Icon Set
  const latestRelease = getLatestReleaseNote();

  useEffect(() => {
    // Check for version update
    const storedVersion = localStorage.getItem('app_version');
    if (storedVersion !== latestRelease.version) {
       setShowPatchNotes(true);
    }
  }, []);

  const handleClosePatchNotes = () => {
    localStorage.setItem('app_version', latestRelease.version);
    setShowPatchNotes(false);
  };

  // Theme & Icon Set Persistence
  useEffect(() => {
    if (user) {
      // Settings Listener (Theme & Icons)
      const settingsRef = ref(db, `users/${user.uid}/settings`);
      const unsubSettings = onValue(settingsRef, (snapshot) => {
        const settings = snapshot.val() || {};
        const customization = settings.customization || {};
        
        // Theme Logic with Fallback
        const theme = customization.theme || settings.theme || 'default';
        document.documentElement.setAttribute('data-theme', theme);

        // Icon Set
        const iconSetVal = settings.iconSet;
        if (iconSetVal) {
           document.documentElement.setAttribute('data-icon-set', iconSetVal);
           setIconSet(iconSetVal);
        }
      });

      return () => {
        unsubSettings();
      };
    }
  }, [user]);

  // Keyboard Shortcut for Command Palette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setShowCommandPalette(!showCommandPalette);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showCommandPalette, setShowCommandPalette]);

  if (loading) {
    return <PageLoader message="Initializing UnifyStudy..." />;
  }

  // Auth Routes Wrapper
  if (!user) {
    return (
      <div className="app-layout">
        <Routes>
          <Route path="/signup" element={<SignUp onLoginSuccess={setUser} />} />
          <Route path="/login" element={<SignUp onLoginSuccess={setUser} />} />
          <Route path="/desktop-auth" element={<DesktopAuth />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="*" element={<AuthWrapper onSuccess={setUser} />} />
        </Routes>
      </div>
    );
  }

  return (
    <TimerProvider>
      <div className={`app-layout ${focusModeActive ? 'focus-mode-active' : ''}`}>
        {/* <InvitationModal /> */}
        
        {/* Use Context State for Sidebar */}
        <ErrorBoundary fallback={<div style={{width: 250, background: '#111', color: 'red', padding: 20}}>Sidebar Error</div>}>
            <Sidebar />
        </ErrorBoundary>

        <div className={`main-content ${isNavCollapsed ? 'collapsed' : ''}`}>
          <AnimatePresence mode="wait">
            <Suspense fallback={<PageLoader message="Loading content..." />}>
              {/* Route-scoped error boundary. The `key={location.pathname}`
                  forces React to mount a fresh boundary on every
                  navigation, so a crash on one page can't permanently
                  stick — visiting any other route resets the state.
                  The chrome (sidebar, command palette, timer widget) is
                  outside this boundary so it stays usable even when a
                  feature page throws. */}
              <ErrorBoundary
                key={location.pathname}
                fallback={
                  <div className="full-size scrollable" style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexDirection: 'column', textAlign: 'center', padding: '48px 24px',
                  }}>
                    <h2 style={{ fontSize: 24, marginBottom: 8 }}>This page hit an error</h2>
                    <p style={{ color: 'var(--color-text-muted, #94a3b8)', marginBottom: 20 }}>
                      The rest of the app is still working. Try a different page from the sidebar.
                    </p>
                    <button
                      onClick={() => window.location.reload()}
                      style={{
                        padding: '10px 18px', borderRadius: 10, border: 'none',
                        background: 'var(--color-primary, #6366f1)', color: 'white',
                        fontWeight: 600, cursor: 'pointer',
                      }}
                    >
                      Reload the app
                    </button>
                  </div>
                }
              >
              <Routes location={location} key={location.pathname}>

                <Route path="/" element={<Navigate to="/dashboard" replace />} />

                <Route path="/dashboard" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size scrollable">
                    <Dashboard user={user} />
                  </motion.div>
                } />

                <Route path="/pomodoro" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <Pomodoro />
                  </motion.div>
                } />

                <Route path="/todo" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <TodoPage />
                  </motion.div>
                } />

                <Route path="/mindmap" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <MindMap />
                  </motion.div>
                } />

                <Route path="/timetable" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <MyTimetable user={user} />
                  </motion.div>
                } />

                {/* Legacy Calendar Route */}
                <Route path="/calendar" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <YearlyCalendar />
                  </motion.div>
                } />

                <Route path="/grades" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <Grades />
                  </motion.div>
                } />

                <Route path="/leaderboard" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <Leaderboard />
                  </motion.div>
                } />

                <Route path="/shop" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size scrollable">
                    <Shop />
                  </motion.div>
                } />

                {/* WORKSPACE REMOVED FOR ARCHIVE
                <Route path="/workspace" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <Workspace user={user} />
                  </motion.div>
                } />
                */}

                <Route path="/profile" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <Profile />
                  </motion.div>
                } />

                <Route path="/chat" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <Chat />
                  </motion.div>
                } />

                <Route path="/nova" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <Nova />
                  </motion.div>
                } />

                <Route path="/flashcards" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <Flashcards />
                  </motion.div>
                } />

                <Route path="/analytics" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <Analytics />
                  </motion.div>
                } />

                <Route path="/habits" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <HabitTracker />
                  </motion.div>
                } />

                <Route path="/notes" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <StickyWall />
                  </motion.div>
                } />



                <Route path="/resources" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size">
                    <ResourceLibrary user={user} />
                  </motion.div>
                } />

                <Route path="/settings" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size scrollable">
                    <SettingsPage />
                  </motion.div>
                } />

                <Route path="/privacy" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size scrollable">
                    <PrivacyPolicy />
                  </motion.div>
                } />

                <Route path="/terms" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size scrollable">
                    <TermsOfService />
                  </motion.div>
                } />

                {/* Catch all for authenticated users — show a friendly
                    404 rather than silently redirecting, so users notice
                    when a link is wrong. */}
                <Route path="*" element={
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="full-size scrollable">
                    <NotFoundPage />
                  </motion.div>
                } />

              </Routes>
              </ErrorBoundary>
            </Suspense>
          </AnimatePresence>

          <TimerWidget />
          {user && <NotificationManager user={user} />}

          <Suspense fallback={null}>
            {user && showStandup && <DailyStandup user={user} onClose={() => setShowStandup(false)} />}
            <OfflineIndicator />
            {user && showMusicPlayer && <GlobalPlayer />}
            <UpdateNotification />
          </Suspense>
          
          <CommandPalette isOpen={showCommandPalette} onClose={() => setShowCommandPalette(false)} user={user} />
          <UserProfileModal />

        </div>
        
        <PatchNotesModal 
            isOpen={showPatchNotes} 
            onClose={handleClosePatchNotes} 
            releaseNote={latestRelease} 
        />

        {/* Focus Mode Overlay */}
        <Suspense fallback={null}>
            <FocusMode 
                isActive={focusModeActive} 
                onClose={() => setFocusModeActive(false)} 
            />
        </Suspense>
      </div>
    </TimerProvider>
  );
};

export default AppLayout;
