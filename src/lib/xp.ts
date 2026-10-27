import { useState, useEffect } from "react";

export interface XPHistoryItem {
  id: string;
  amount: number;
  reason: string;
  timestamp: number;
}

export interface XPState {
  totalXP: number;
  level: number;
  levelTitle: string;
  currentLevelXP: number;
  nextLevelXP: number;
  streakDays: number;
  lastActiveDate: string; // YYYY-MM-DD
  todayXP: number;
  todayDate: string; // YYYY-MM-DD
  dailyBonusClaimed: boolean;
  watchSecondsTotal: number;
  completedLectures: string[];
  viewedNotes: string[];
  history: XPHistoryItem[];
}

const STORAGE_KEY = "pw_student_xp_data";
const XP_EVENT_NAME = "pw_xp_updated";
const XP_TOAST_EVENT = "pw_xp_earned_toast";

export interface XPToastPayload {
  amount: number;
  reason: string;
  leveledUp?: boolean;
  newLevel?: number;
  levelTitle?: string;
}

export const LEVEL_TIERS = [
  { level: 1, minXP: 0, maxXP: 50, title: "PW Aspirant", badge: "🌱" },
  { level: 2, minXP: 50, maxXP: 150, title: "Dedicated Learner", badge: "📚" },
  { level: 3, minXP: 150, maxXP: 350, title: "Concept Master", badge: "⚡" },
  { level: 4, minXP: 350, maxXP: 750, title: "Batch Topper", badge: "🎯" },
  { level: 5, minXP: 750, maxXP: 1500, title: "AIR 1 Challenger", badge: "🏆" },
  { level: 6, minXP: 1500, maxXP: 5000, title: "PW Legend", badge: "👑" },
];

function getTodayString(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getYesterdayString(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function computeLevelInfo(totalXP: number): {
  level: number;
  levelTitle: string;
  currentLevelXP: number;
  nextLevelXP: number;
  badge: string;
} {
  for (let i = LEVEL_TIERS.length - 1; i >= 0; i--) {
    const tier = LEVEL_TIERS[i];
    if (totalXP >= tier.minXP) {
      return {
        level: tier.level,
        levelTitle: tier.title,
        currentLevelXP: totalXP - tier.minXP,
        nextLevelXP: tier.maxXP - tier.minXP,
        badge: tier.badge,
      };
    }
  }
  return {
    level: 1,
    levelTitle: "PW Aspirant",
    currentLevelXP: totalXP,
    nextLevelXP: 50,
    badge: "🌱",
  };
}

export function getInitialXPState(): XPState {
  const today = getTodayString();
  const info = computeLevelInfo(0);
  return {
    totalXP: 0,
    level: info.level,
    levelTitle: info.levelTitle,
    currentLevelXP: info.currentLevelXP,
    nextLevelXP: info.nextLevelXP,
    streakDays: 1,
    lastActiveDate: today,
    todayXP: 0,
    todayDate: today,
    dailyBonusClaimed: false,
    watchSecondsTotal: 0,
    completedLectures: [],
    viewedNotes: [],
    history: [],
  };
}

export function getXPState(): XPState {
  if (typeof window === "undefined") {
    return getInitialXPState();
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = getInitialXPState();
      saveXPState(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<XPState>;
    const today = getTodayString();
    const yesterday = getYesterdayString();

    let streakDays = parsed.streakDays || 1;
    let dailyBonusClaimed = parsed.dailyBonusClaimed ?? false;
    let todayXP = parsed.todayXP || 0;

    // Daily streak check:
    if (parsed.todayDate !== today) {
      if (parsed.lastActiveDate === yesterday) {
        // Consecutive day
        streakDays = streakDays + 1;
      } else if (parsed.lastActiveDate !== today) {
        // Streak broken
        streakDays = 1;
      }
      todayXP = 0;
      dailyBonusClaimed = false;
    }

    let totalXP = typeof parsed.totalXP === "number" ? parsed.totalXP : 0;
    let history: XPHistoryItem[] = Array.isArray(parsed.history) ? parsed.history : [];

    // Sanitize: remove unearned 50 welcome XP if previously added
    const hadWelcome = history.some((item) => item.id === "welcome-xp");
    if (hadWelcome) {
      history = history.filter((item) => item.id !== "welcome-xp");
      totalXP = Math.max(0, totalXP - 50);
      todayXP = Math.max(0, todayXP - 50);
    } else if (
      totalXP === 50 &&
      (!parsed.watchSecondsTotal || parsed.watchSecondsTotal === 0) &&
      (!parsed.completedLectures || parsed.completedLectures.length === 0) &&
      (!parsed.viewedNotes || parsed.viewedNotes.length === 0)
    ) {
      totalXP = 0;
      todayXP = 0;
    }

    const levelInfo = computeLevelInfo(totalXP);

    const fullState: XPState = {
      totalXP,
      level: levelInfo.level,
      levelTitle: levelInfo.levelTitle,
      currentLevelXP: levelInfo.currentLevelXP,
      nextLevelXP: levelInfo.nextLevelXP,
      streakDays,
      lastActiveDate: today,
      todayXP,
      todayDate: today,
      dailyBonusClaimed,
      watchSecondsTotal: parsed.watchSecondsTotal || 0,
      completedLectures: Array.isArray(parsed.completedLectures) ? parsed.completedLectures : [],
      viewedNotes: Array.isArray(parsed.viewedNotes) ? parsed.viewedNotes : [],
      history: history.slice(0, 50),
    };

    // Keep sanitized state saved in localStorage
    if (
      hadWelcome ||
      (typeof parsed.totalXP === "number" && parsed.totalXP !== fullState.totalXP)
    ) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(fullState));
      } catch {
        // Ignore
      }
    }

    return fullState;
  } catch {
    return getInitialXPState();
  }
}

export function saveXPState(state: XPState) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(XP_EVENT_NAME, { detail: state }));
  } catch {
    // Ignore localStorage errors
  }
}

/**
 * Awards XP to user, updates streaks/history, checks for level-ups, and fires toast event
 */
export function awardXP(
  amount: number,
  reason: string,
  options?: { silent?: boolean },
): { newXP: number; leveledUp: boolean; newLevel: number; levelTitle: string } {
  const current = getXPState();
  const oldLevel = current.level;
  const newTotal = current.totalXP + amount;
  const levelInfo = computeLevelInfo(newTotal);
  const leveledUp = levelInfo.level > oldLevel;

  const newHistoryItem: XPHistoryItem = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    amount,
    reason,
    timestamp: Date.now(),
  };

  const updated: XPState = {
    ...current,
    totalXP: newTotal,
    level: levelInfo.level,
    levelTitle: levelInfo.levelTitle,
    currentLevelXP: levelInfo.currentLevelXP,
    nextLevelXP: levelInfo.nextLevelXP,
    todayXP: current.todayXP + amount,
    lastActiveDate: getTodayString(),
    history: [newHistoryItem, ...current.history].slice(0, 50),
  };

  saveXPState(updated);

  if (!options?.silent && typeof window !== "undefined") {
    const toastPayload: XPToastPayload = {
      amount,
      reason,
      leveledUp,
      newLevel: levelInfo.level,
      levelTitle: levelInfo.levelTitle,
    };
    window.dispatchEvent(new CustomEvent(XP_TOAST_EVENT, { detail: toastPayload }));
  }

  return {
    newXP: newTotal,
    leveledUp,
    newLevel: levelInfo.level,
    levelTitle: levelInfo.levelTitle,
  };
}

/**
 * Records watch time seconds and awards XP strictly at rate:
 * 1 XP per minute (60 seconds) of actual video watched.
 */
export function recordWatchTime(secondsWatched: number, lectureTitle?: string): number {
  if (secondsWatched <= 0) return 0;
  const current = getXPState();
  const oldTotalSec = current.watchSecondsTotal || 0;
  const newTotalSec = oldTotalSec + secondsWatched;

  const oldMilestones = Math.floor(oldTotalSec / 60);
  const newMilestones = Math.floor(newTotalSec / 60);
  const milestoneDiff = newMilestones - oldMilestones;

  current.watchSecondsTotal = newTotalSec;
  saveXPState(current);

  if (milestoneDiff > 0) {
    // Exactly 1 XP per 1 minute (60 seconds)
    const xpGained = milestoneDiff * 1;
    const titleSnippet = lectureTitle ? ` "${lectureTitle.slice(0, 28)}…"` : "";
    const minText = milestoneDiff > 1 ? `${milestoneDiff} mins` : "1 min";
    awardXP(xpGained, `Watched ${minText} of lecture${titleSnippet}`);
    return xpGained;
  }
  return 0;
}

/**
 * Awards completion bonus when a student finishes watching a lecture
 */
export function recordLectureComplete(lectureId: string, lectureTitle?: string): boolean {
  if (!lectureId) return false;
  const current = getXPState();
  if (current.completedLectures.includes(lectureId)) {
    return false; // Already earned completion bonus for this lecture
  }

  current.completedLectures.push(lectureId);
  saveXPState(current);

  const titleSnippet = lectureTitle ? `: ${lectureTitle.slice(0, 32)}` : "";
  awardXP(50, `Completed Lecture${titleSnippet}`);
  return true;
}

/**
 * Awards XP when opening notes / DPP document
 */
export function recordDocumentStudied(docIdOrUrl: string, docName?: string): boolean {
  if (!docIdOrUrl) return false;
  const current = getXPState();
  if (current.viewedNotes.includes(docIdOrUrl)) {
    return false; // Already earned reading bonus for this doc
  }

  current.viewedNotes.push(docIdOrUrl);
  saveXPState(current);

  const titleSnippet = docName ? ` (${docName.slice(0, 30)})` : "";
  awardXP(15, `Studied notes/DPP document${titleSnippet}`);
  return true;
}

/**
 * Claims daily study streak bonus (+25 XP)
 */
export function claimDailyStreakBonus(): { success: boolean; xpEarned: number } {
  const current = getXPState();
  if (current.dailyBonusClaimed) {
    return { success: false, xpEarned: 0 };
  }

  const bonusXP = 25 + Math.min(current.streakDays * 5, 50); // scales slightly with streak up to 75 XP
  current.dailyBonusClaimed = true;
  saveXPState(current);

  awardXP(bonusXP, `Daily Study Streak Bonus (Day ${current.streakDays}) 🔥`);
  return { success: true, xpEarned: bonusXP };
}

/**
 * React hook to subscribe to real-time XP changes across the application
 */
export function useXP() {
  const [xpState, setXpState] = useState<XPState>(() => getInitialXPState());
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setXpState(getXPState());
    setIsMounted(true);

    const handleUpdate = () => {
      setXpState(getXPState());
    };
    window.addEventListener(XP_EVENT_NAME, handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener(XP_EVENT_NAME, handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  return { ...xpState, isMounted };
}

/**
 * React hook to listen for XP Earned toasts
 */
export function useXPToast(onToast: (payload: XPToastPayload) => void) {
  useEffect(() => {
    const handleToast = (e: Event) => {
      const customEvent = e as CustomEvent<XPToastPayload>;
      if (customEvent.detail) {
        onToast(customEvent.detail);
      }
    };
    window.addEventListener(XP_TOAST_EVENT, handleToast);
    return () => {
      window.removeEventListener(XP_TOAST_EVENT, handleToast);
    };
  }, [onToast]);
}
