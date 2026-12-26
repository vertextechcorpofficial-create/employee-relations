import { DepartmentSchedule, UserSchedule } from "../type";

const DAY_NAME_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

function parseDayToken(token: string): number | null {
  const cleaned = token.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!cleaned) return null;
  if (cleaned in DAY_NAME_MAP) return DAY_NAME_MAP[cleaned];
  if (/^[0-6]$/.test(cleaned)) return Number(cleaned);
  return null;
}

function parseWorkdaysNote(note: string): Set<number> | null {
  const trimmed = note.trim();
  if (!trimmed) return null;

  // Match range like "Mon–Sat", "Mon-Fri", "Monday to Saturday"
  const rangeMatch = trimmed.match(/([a-zA-Z]+)\s*(?:[-–—]|to)\s*([a-zA-Z]+)/i);
  if (rangeMatch) {
    const startDay = parseDayToken(rangeMatch[1]);
    const endDay = parseDayToken(rangeMatch[2]);
    if (startDay !== null && endDay !== null) {
      const workDays = new Set<number>();
      let d = startDay;
      for (let i = 0; i < 7; i++) {
        workDays.add(d);
        if (d === endDay) break;
        d = (d + 1) % 7;
      }
      return workDays;
    }
  }

  // Match comma/slash separated list like "Mon, Tue, Wed, Thu, Fri"
  const tokens = trimmed.split(/[,/&]+|\band\b/i);
  const workDays = new Set<number>();
  for (const token of tokens) {
    const parsed = parseDayToken(token);
    if (parsed !== null) workDays.add(parsed);
  }
  return workDays.size > 0 ? workDays : null;
}

function complementDays(workDays: Set<number>): Set<number> {
  const restDays = new Set<number>();
  for (let d = 0; d < 7; d++) {
    if (!workDays.has(d)) restDays.add(d);
  }
  return restDays;
}

/**
 * Returns JS Date.getDay() indices (0 = Sunday .. 6 = Saturday) that are rest days
 * based on user_schedule (priority) or department_schedule, defaulting to Sunday.
 */
export function getRestDayIndices(
  userSchedule?: UserSchedule | null,
  departmentSchedule?: DepartmentSchedule | null
): Set<number> {
  // 1. Explicit rest_day string on user_schedule (e.g. "Sunday", "Sat, Sun")
  if (userSchedule?.rest_day && userSchedule.rest_day.trim()) {
    const tokens = userSchedule.rest_day.split(/[,/&]+|\band\b/i);
    const restDays = new Set<number>();
    for (const token of tokens) {
      const parsed = parseDayToken(token);
      if (parsed !== null) restDays.add(parsed);
    }
    if (restDays.size > 0) return restDays;
  }

  // 2. workdays_note on user_schedule (e.g. "Mon–Sat")
  if (userSchedule?.workdays_note) {
    const workDays = parseWorkdaysNote(userSchedule.workdays_note);
    if (workDays) return complementDays(workDays);
  }

  // 3. working_days on user_schedule (bitmask if > 7, or day count 5/6/7)
  if (userSchedule && typeof userSchedule.working_days === "number") {
    const wd = userSchedule.working_days;
    if (wd > 7) {
      // Bitmask: bit 0 = Mon (1), bit 1 = Tue (2), ..., bit 5 = Sat (32), bit 6 = Sun (64)
      const restDays = new Set<number>();
      for (let bit = 0; bit < 7; bit++) {
        const jsDay = (bit + 1) % 7;
        if ((wd & (1 << bit)) === 0) {
          restDays.add(jsDay);
        }
      }
      return restDays;
    }
    if (wd === 5) return new Set([0, 6]);
    if (wd === 6) return new Set([0]);
    if (wd === 7) return new Set();
  }

  // 4. workdays_note on department_schedule (e.g. "Mon–Sat")
  if (departmentSchedule?.workdays_note) {
    const workDays = parseWorkdaysNote(departmentSchedule.workdays_note);
    if (workDays) return complementDays(workDays);
  }

  // 5. working_days count on department_schedule
  if (departmentSchedule && typeof departmentSchedule.working_days === "number") {
    const wd = departmentSchedule.working_days;
    if (wd === 5) return new Set([0, 6]);
    if (wd === 6) return new Set([0]);
    if (wd === 7) return new Set();
  }

  // 6. Default fallback: Sunday
  return new Set([0]);
}

export function isDateRestDay(
  dateStr: string | undefined | null,
  restDayIndices: Set<number>
): boolean {
  if (!dateStr) return false;
  const datePart = dateStr.split("T")[0];
  const parts = datePart.split("-");
  if (parts.length === 3) {
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (!isNaN(d.getTime())) {
      return restDayIndices.has(d.getDay());
    }
  }
  const fallback = new Date(dateStr);
  return !isNaN(fallback.getTime()) && restDayIndices.has(fallback.getDay());
}
