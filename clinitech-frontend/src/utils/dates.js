// src/utils/dates.js

export function getLocalIsoDate(dateInput = new Date()) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getYesterdayLocalIsoDate() {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return getLocalIsoDate(date);
}

export function getDaysAgoLocalIsoDate(days) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return getLocalIsoDate(date);
}

export function getMonthStartLocalIsoDate() {
  const date = new Date();
  date.setDate(1);
  return getLocalIsoDate(date);
}

export function calculateAgeYears(birthDateStr) {
  if (!birthDateStr) return null;
  const [y, m, d] = String(birthDateStr).split('-').map(Number);
  if (!y || !m || !d) return null;
  const today = new Date();
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? age : null;
}

export function combineLocalDateAndTime(dateStr, timeStr = '09:00') {
  if (!dateStr) return '';
  const normalizedTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
  const localDate = new Date(`${dateStr}T${normalizedTime}`);
  return Number.isNaN(localDate.getTime()) ? '' : localDate.toISOString();
}
