import type { MedicationItem } from "@/types";

export interface MedicalHistoryEntry {
  id: string;
  kind: "APPOINTMENT" | "PRESCRIPTION" | "MEDICAL_REPORT";
  timestamp: string;
  title: string;
  subtitle: string;
  doctorName: string;
  departmentName?: string;
  status?: string;
  details?: string | null;
  medications?: MedicationItem[];
  fileUrl?: string | null;
  category?: string;
  followUpDate?: string | null;
}

/**
 * Custom O(n log n) Merge Sort for chronological ordering of patient medical history.
 */
export function mergeSortHistory<T>(
  items: T[],
  getTimestamp: (item: T) => number,
  order: "asc" | "desc" = "desc"
): T[] {
  if (items.length <= 1) {
    return items.slice();
  }

  const mid = Math.floor(items.length / 2);
  const left = mergeSortHistory(items.slice(0, mid), getTimestamp, order);
  const right = mergeSortHistory(items.slice(mid), getTimestamp, order);

  return mergeArrays(left, right, getTimestamp, order);
}

function mergeArrays<T>(
  left: T[],
  right: T[],
  getTimestamp: (item: T) => number,
  order: "asc" | "desc"
): T[] {
  const result: T[] = [];
  let i = 0;
  let j = 0;

  while (i < left.length && j < right.length) {
    const tLeft = getTimestamp(left[i]!);
    const tRight = getTimestamp(right[j]!);

    const pickLeft = order === "asc" ? tLeft <= tRight : tLeft >= tRight;
    if (pickLeft) {
      result.push(left[i]!);
      i += 1;
    } else {
      result.push(right[j]!);
      j += 1;
    }
  }

  while (i < left.length) {
    result.push(left[i]!);
    i += 1;
  }

  while (j < right.length) {
    result.push(right[j]!);
    j += 1;
  }

  return result;
}

export function sortMedicalHistoryTimeline(
  entries: MedicalHistoryEntry[],
  order: "asc" | "desc" = "desc"
): MedicalHistoryEntry[] {
  return mergeSortHistory(
    entries,
    (entry) => new Date(entry.timestamp).getTime(),
    order
  );
}
