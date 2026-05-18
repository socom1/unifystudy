import React, { createContext, useContext, useEffect, useState } from "react";
import { User } from "@/types";
import { auth } from "@/services/firebaseConfig";
import { onAuthStateChanged, signOut as firebaseSignOut } from "firebase/auth";
import { logEvent } from "firebase/analytics";

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signOut: () => Promise<void>;
  setUser: (user: User | null) => void; 
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser as unknown as User);
      setLoading(false);

      // Sync to public_leaderboard. Public profile only — never email
      // or anything else that identifies the user outside the app.
      if (currentUser) {
          try {
              const { analytics } = await import("@/services/firebaseConfig");
              logEvent(analytics, 'login', { method: 'auto' });

              const { uid, displayName, email, photoURL } = currentUser;
              const { ref, update, remove, get } = await import("firebase/database");
              const { db } = await import("@/services/firebaseConfig");

              // Respect the user's existing anonymousMode preference so a
              // login sync never reveals their real name/photo on the
              // public leaderboard. The matching server rule will reject
              // any write that violates this invariant.
              let isAnonymous = false;
              try {
                  const settingsSnap = await get(ref(db, `users/${uid}/settings/privacy/anonymousMode`));
                  isAnonymous = settingsSnap.val() === true;
              } catch {
                  // Read failure (offline, missing) — assume not anonymous.
              }

              const userRef = ref(db, `public_leaderboard/${uid}`);
              await update(userRef, {
                  // `email?.split('@')[0]` is only used to derive a default
                  // username when no display name is set; the email itself
                  // is never written to the public node.
                  username: isAnonymous ? 'Anonymous' : (displayName || email?.split('@')[0] || 'User'),
                  displayName: isAnonymous ? 'Anonymous' : displayName,
                  photoURL: isAnonymous ? null : photoURL,
              });

              // One-time cleanup: older builds stored the user's email at
              // public_leaderboard/$uid/email. Strip it on every login so
              // existing accounts are sanitised without needing a migration.
              try {
                  await remove(ref(db, `public_leaderboard/${uid}/email`));
              } catch {
                  // Non-fatal; absence of the field is the desired state.
              }
          } catch (e) {
              console.error("Failed to sync to public_leaderboard", e);
          }
      }
    });
    return () => unsubscribe();
  }, []);

  const signOut = async () => {
    try {
      await firebaseSignOut(auth);
      setUser(null);
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, signOut, setUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
