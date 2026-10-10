import { useState, useEffect, useCallback } from "react";

export interface EnrolledBatch {
  id: string;
  name: string;
  byName?: string;
  class?: string;
  previewImage?: string;
  language?: string;
  status?: string;
  type?: string;
  feeTotal?: number;
  enrolledAt: number; // Unix timestamp ms
  lastAccessedAt?: number;
}

const STORAGE_KEY = "pw_enrolled_batches_v1";
const ENROLL_EVENT = "pw:enrolled_batches_changed";

/**
 * Reads enrolled batches from localStorage
 */
export function getEnrolledBatches(): EnrolledBatch[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Saves enrolled batches to localStorage and broadcasts change
 */
function saveEnrolledBatches(batches: EnrolledBatch[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(batches));
    window.dispatchEvent(
      new CustomEvent(ENROLL_EVENT, {
        detail: { count: batches.length, batches },
      }),
    );
  } catch {
    // ignore storage write errors
  }
}

/**
 * Checks if a batch ID is currently enrolled
 */
export function isBatchEnrolled(batchId?: string): boolean {
  if (!batchId) return false;
  const list = getEnrolledBatches();
  return list.some((b) => b.id === batchId);
}

export interface BatchEnrollInput {
  _id: string;
  name: string;
  byName?: string;
  class?: string;
  previewImage?: string;
  language?: string;
  status?: string;
  type?: string;
  feeTotal?: number;
}

/**
 * Enrolls into a batch. Returns true if successfully enrolled, false if already enrolled.
 */
export function enrollBatch(batch: BatchEnrollInput): boolean {
  if (!batch || !batch._id) return false;
  const list = getEnrolledBatches();
  const existingIndex = list.findIndex((b) => b.id === batch._id);
  if (existingIndex !== -1) {
    return false; // Already enrolled
  }

  const newItem: EnrolledBatch = {
    id: batch._id,
    name: batch.name,
    byName: batch.byName,
    class: batch.class,
    previewImage: batch.previewImage,
    language: batch.language,
    status: batch.status,
    type: batch.type,
    feeTotal: batch.feeTotal,
    enrolledAt: Date.now(),
    lastAccessedAt: Date.now(),
  };

  const updated = [newItem, ...list];
  saveEnrolledBatches(updated);
  return true;
}

/**
 * Unenrolls from a batch by ID. Returns true if un-enrolled, false if not found.
 */
export function unenrollBatch(batchId: string): boolean {
  if (!batchId) return false;
  const list = getEnrolledBatches();
  const filtered = list.filter((b) => b.id !== batchId);
  if (filtered.length === list.length) {
    return false;
  }
  saveEnrolledBatches(filtered);
  return true;
}

/**
 * Toggles enrollment status. Returns the new enrolled state (true if now enrolled, false if unenrolled).
 */
export function toggleBatchEnrollment(batch: BatchEnrollInput): boolean {
  if (isBatchEnrolled(batch._id)) {
    unenrollBatch(batch._id);
    return false;
  } else {
    enrollBatch(batch);
    return true;
  }
}

/**
 * Updates the last accessed timestamp for an enrolled batch
 */
export function touchBatchAccess(batchId: string): void {
  if (!batchId) return;
  const list = getEnrolledBatches();
  const index = list.findIndex((b) => b.id === batchId);
  if (index === -1) return;

  const item = list[index];
  const updatedItem: EnrolledBatch = { ...item, lastAccessedAt: Date.now() };
  const updatedList = [updatedItem, ...list.filter((b) => b.id !== batchId)];
  saveEnrolledBatches(updatedList);
}

/**
 * React hook for live enrolled batch state across the app
 */
export function useEnrolledBatches() {
  const [batches, setBatches] = useState<EnrolledBatch[]>([]);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setBatches(getEnrolledBatches());
    setIsMounted(true);

    const handleCustomChange = () => {
      setBatches(getEnrolledBatches());
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setBatches(getEnrolledBatches());
      }
    };

    window.addEventListener(ENROLL_EVENT, handleCustomChange);
    window.addEventListener("storage", handleStorageChange);

    return () => {
      window.removeEventListener(ENROLL_EVENT, handleCustomChange);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

  const isEnrolled = useCallback(
    (batchId?: string) => {
      if (!isMounted || !batchId) return false;
      return batches.some((b) => b.id === batchId);
    },
    [batches, isMounted],
  );

  const enroll = useCallback((batch: BatchEnrollInput) => {
    return enrollBatch(batch);
  }, []);

  const unenroll = useCallback((batchId: string) => {
    return unenrollBatch(batchId);
  }, []);

  const toggle = useCallback((batch: BatchEnrollInput) => {
    return toggleBatchEnrollment(batch);
  }, []);

  return {
    enrolledBatches: batches,
    count: isMounted ? batches.length : 0,
    isMounted,
    isEnrolled,
    enroll,
    unenroll,
    toggle,
  };
}
