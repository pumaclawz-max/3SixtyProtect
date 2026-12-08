import type { Course } from './types';

/**
 * Optional add-on offered when booking a course: Emergency First Aid at Work
 * on the first day of a Door Supervisor course, at a reduced price.
 *
 * The add-on is a real course date (course_type 'emergency_first_aid') so it
 * has its own space count and booking; only the price differs from booking it
 * on its own. Change the price here.
 */
export const FIRST_AID_ADDON = {
  /** Course type the add-on is offered with. */
  forType: 'door_supervision',
  /** Course type of the add-on date. */
  addonType: 'emergency_first_aid',
  /** Price when booked together with the main course (GBP). */
  price: 59.99,
  label: 'Emergency First Aid at Work',
} as const;

function isBookable(c: Course): boolean {
  return c.status === 'published' && c.available_spaces > 0;
}

/** The First Aid date that can be added to `course`, if there is one. */
export function findFirstAidAddon(course: Course | null | undefined, courses: Course[]): Course | null {
  if (!course || course.course_type !== FIRST_AID_ADDON.forType) return null;
  return (
    courses.find(
      (c) => c.course_type === FIRST_AID_ADDON.addonType && c.start_date === course.start_date && isBookable(c),
    ) ?? null
  );
}

/** Server-side check that `addon` really is the add-on for `course`. */
export function isValidFirstAidAddon(course: Course, addon: Course): boolean {
  return (
    course.course_type === FIRST_AID_ADDON.forType &&
    addon.course_type === FIRST_AID_ADDON.addonType &&
    addon.start_date === course.start_date &&
    isBookable(addon)
  );
}
