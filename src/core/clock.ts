// Dates as DOGGO Stack records them. Kept in one place so that tests can give their own time.

// The day it is where the person is, as YYYY-MM-DD.
export function today(now: Date = new Date()): string {
  const pad = (number: number) => String(number).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
