import { Student } from '../types';

/**
 * Natural room number comparison:
 * Rooms are sorted naturally and numerically (e.g., 1, 2, 10, 101, 102, 201).
 * Unassigned / Pending / empty rooms are placed at the end.
 */
export function compareRoomNumbers(roomA?: string | number, roomB?: string | number): number {
  const a = String(roomA ?? '').trim();
  const b = String(roomB ?? '').trim();

  const isAUnassigned = !a || a.toLowerCase() === 'unassigned' || a.toLowerCase() === 'pending' || a === '-';
  const isBUnassigned = !b || b.toLowerCase() === 'unassigned' || b.toLowerCase() === 'pending' || b === '-';

  if (isAUnassigned && isBUnassigned) return 0;
  if (isAUnassigned) return 1;
  if (isBUnassigned) return -1;

  // Natural numeric comparison (handles numbers, room numbers with letters, etc.)
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Sorts a student list according to room number (ascending by default),
 * and alphabetically by student name if room numbers are the same.
 */
export function sortStudentsByRoom(studentsList: Student[], ascending = true): Student[] {
  return [...studentsList].sort((a, b) => {
    const roomDiff = compareRoomNumbers(a.room, b.room);
    if (roomDiff !== 0) {
      return ascending ? roomDiff : -roomDiff;
    }
    return (a.name || '').localeCompare(b.name || '');
  });
}
