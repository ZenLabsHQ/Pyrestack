/**
 * Converts a Firestore Timestamp, Date, or plain seconds-object to a JavaScript Date.
 * Returns null for null/undefined values.
 *
 * Handles all three forms Firestore timestamps can take:
 *   - firebase/firestore Timestamp        (.toDate() method)
 *   - firebase-admin Timestamp            (.toDate() method)
 *   - Plain object from JSON/localStorage ({ seconds: number, nanoseconds: number })
 *   - Already a Date                      (returned as-is)
 *
 * Example:
 *   const date = dateFromTimestamp(doc.createdAt);  // always a Date | null
 */
export function dateFromTimestamp(value: unknown): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;

  if (typeof value === 'object' && value !== null) {
    // Firestore Timestamp — both firebase/firestore and firebase-admin
    if (typeof (value as Record<string, unknown>)['toDate'] === 'function') {
      return (value as { toDate(): Date }).toDate();
    }
    // Plain seconds/nanoseconds object (e.g. after JSON.parse or localStorage restore)
    if ('seconds' in value && typeof (value as Record<string, unknown>)['seconds'] === 'number') {
      return new Date((value as { seconds: number }).seconds * 1000);
    }
  }

  return null;
}

/**
 * Recursively converts all Firestore Timestamp values in an object to JavaScript Dates.
 * Safe to call on any plain object — non-timestamp values are left unchanged.
 * Arrays are walked but their items are also converted if they are Timestamps.
 */
export function convertTimestamps<T extends Record<string, unknown>>(obj: T): T {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined) {
      result[key] = value;
    } else if (value instanceof Date) {
      result[key] = value;
    } else if (typeof value === 'object' && typeof (value as Record<string, unknown>)['toDate'] === 'function') {
      // Firestore Timestamp
      result[key] = (value as { toDate(): Date }).toDate();
    } else if (typeof value === 'object' && 'seconds' in (value as object) && typeof (value as Record<string, unknown>)['seconds'] === 'number') {
      // Serialized Timestamp from localStorage
      result[key] = new Date((value as { seconds: number }).seconds * 1000);
    } else if (Array.isArray(value)) {
      result[key] = value.map((item) =>
        item !== null && typeof item === 'object'
          ? convertTimestamps(item as Record<string, unknown>)
          : item,
      );
    } else if (typeof value === 'object' && value !== null) {
      result[key] = convertTimestamps(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }

  return result as T;
}
