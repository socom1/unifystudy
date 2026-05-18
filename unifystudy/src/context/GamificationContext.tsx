import React, { createContext, useContext, useState, useEffect } from 'react';
import { db, auth } from '@/services/firebaseConfig';
import { ref, onValue, incrementCounters } from "@/services/offline/safeDatabase";
import { subscribePending } from '@/services/offline';
import { toast } from 'sonner';
import { syncUserToLeaderboard } from '@/services/leaderboardService';

interface GamificationContextType {
  xp: number;
  level: number;
  progress: number; // 0-100% to next level
  streak: number;
  addXP: (amount: number, reason: string) => Promise<void>;
}

const GamificationContext = createContext<GamificationContextType | undefined>(undefined);

export const useGamification = () => {
    const context = useContext(GamificationContext);
    if (!context) {
        throw new Error("useGamification must be used within a GamificationProvider");
    }
    return context;
};

// Level Curve: Level = sqrt(XP / 100)
// XP = 100 * Level^2
// Level 1: 100 XP
// Level 2: 400 XP
// Level 3: 900 XP ...
const calculateLevel = (xp: number) => Math.floor(Math.sqrt(xp / 100)) || 1;
const calculateXPForLevel = (level: number) => 100 * Math.pow(level, 2);

export const GamificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    // Server-confirmed values (from Firebase onValue).
    const [serverXp, setServerXp] = useState(0);
    const [streak, setStreak] = useState(0);
    const [userId, setUserId] = useState<string | null>(null);

    // Optimistic XP delta currently queued offline. The displayed XP is
    // serverXp + pendingXp; once the sync engine flushes the increment op,
    // pendingXp drops back to zero and serverXp catches up.
    const [pendingXp, setPendingXp] = useState(0);

    // Listen to Auth
    useEffect(() => {
        const unsub = auth.onAuthStateChanged((u) => setUserId(u ? u.uid : null));
        return () => unsub();
    }, []);

    // Listen to Stats
    useEffect(() => {
        if (!userId) {
            setServerXp(0);
            return;
        }

        const statsRef = ref(db, `users/${userId}/stats`);

        // --- SYNC LEADERBOARD ---
        // Ensure public data matches private data on load
        syncUserToLeaderboard(userId);

        const unsub = onValue(statsRef, (snapshot) => {
            const data = snapshot.val();
            const currentXP = data?.xp || 0;
            const currentStreak = data?.currentStreak || 0;
            setServerXp(currentXP);
            setStreak(currentStreak);
        });

        return () => unsub();
    }, [userId]);

    // Subscribe to any pending offline XP deltas for this user.
    useEffect(() => {
        if (!userId) {
            setPendingXp(0);
            return;
        }
        const path = `users/${userId}/stats`;
        return subscribePending(path, (deltas) => {
            setPendingXp(deltas.xp ?? 0);
        });
    }, [userId]);

    // Derived display values include any optimistic delta.
    const xp = serverXp + pendingXp;
    const level = calculateLevel(xp);
    const currentLevelBaseXP = calculateXPForLevel(level);
    const nextLevelXP = calculateXPForLevel(level + 1);
    const xpInCurrentLevel = xp - currentLevelBaseXP;
    const xpNeededForNextLevel = nextLevelXP - currentLevelBaseXP;
    const progress = Math.min(
        100,
        Math.max(0, (xpInCurrentLevel / xpNeededForNextLevel) * 100)
    );

    const addXP = async (amount: number, reason: string) => {
        if (!userId || amount === 0) return;

        const statsRef = ref(db, `users/${userId}/stats`);

        // Level-up prediction uses the optimistic total so the toast fires
        // even when offline.
        const oldLevel = calculateLevel(xp);
        const newLevel = calculateLevel(xp + amount);

        try {
            // Durable, offline-safe atomic counter increment. Resolves as
            // soon as the op is persisted to IndexedDB; the actual write
            // to Firebase happens immediately if online, or when the
            // network returns.
            await incrementCounters(statsRef, { xp: amount });

            if (newLevel > oldLevel) {
                toast.success(`Leveled Up! 🎉`, {
                    description: `You reached Level ${newLevel}!`,
                    duration: 5000,
                });
            } else {
                toast.success(`+${amount} XP: ${reason}`, {
                    duration: 2000,
                    position: 'bottom-right',
                    description: `Total: ${xp + amount} XP`
                });
            }
        } catch (error) {
            console.error("Failed to queue XP gain", error);
            toast.error("Failed to record progress");
        }
    };

    return (
        <GamificationContext.Provider value={{ xp, level, progress, streak, addXP }}>
            {children}
        </GamificationContext.Provider>
    );
};
