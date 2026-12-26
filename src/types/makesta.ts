import type { Timestamp } from 'firebase/firestore';

export type Gender = 'L' | 'P';
export type AttendanceMethod = 'qr' | 'manual';

export const TOTAL_SESSIONS = 9;

export interface EventConfig {
  eventTitle: string;
  organizer: string;
  eventDates?: string;
  location?: string;
  activeSessionId: number;
  totalParticipants?: number;
  updatedAt?: Timestamp | Date | null;
}

export interface Session {
  id: number;
  name: string;
  schedule: string;
  isActive: boolean;
  presentCount?: number;
  ipnuCount?: number;
  ippnuCount?: number;
}

export interface Participant {
  code: string;
  name: string;
  gender: Gender;
  origin: string;
  createdAt?: Timestamp | Date | null;
}

export interface ParticipantAttendance {
  id: string;
  participantCode: string;
  sessionId: number;
  recordedBy: string;
  method: AttendanceMethod;
  timestamp?: Timestamp | Date | null;
}

export interface CommitteeMember {
  uid: string;
  displayName: string;
  active: boolean;
  createdAt?: Timestamp | Date | null;
}

export interface AdminUser {
  uid: string;
  displayName: string;
  createdAt?: Timestamp | Date | null;
}

export const ADMIN_EMAIL = 'rayondakom2025@gmail.com';
export const USERNAME_DOMAIN = 'makesta.local';

export const DEFAULT_EVENT_CONFIG: EventConfig = {
  eventTitle: 'Makesta ZONA Selatan Majalengka',
  organizer: 'PC IPNU IPPNU Kabupaten Majalengka',
  eventDates: '2 Hari Pelaksanaan',
  location: 'Zona Selatan, Kabupaten Majalengka',
  activeSessionId: 1,
};

export const DEFAULT_SESSIONS: Session[] = [
  { id: 1, name: 'Pembukaan & Kontrak Belajar', schedule: 'Hari 1 · 08:30', isActive: true },
  { id: 2, name: 'Ke-Aswaja-an', schedule: 'Hari 1 · 10:30', isActive: false },
  { id: 3, name: 'Ke-NU-an', schedule: 'Hari 1 · 13:30', isActive: false },
  { id: 4, name: 'Ke-IPNU/IPPNU-an', schedule: 'Hari 1 · 15:30', isActive: false },
  { id: 5, name: 'Ke-Organisasian', schedule: 'Hari 1 · 19:30', isActive: false },
  { id: 6, name: 'Kepemimpinan', schedule: 'Hari 2 · 08:00', isActive: false },
  { id: 7, name: 'Kebangsaan & Analisis Sosial', schedule: 'Hari 2 · 10:00', isActive: false },
  { id: 8, name: 'Study Gender & Komunikasi', schedule: 'Hari 2 · 13:00', isActive: false },
  { id: 9, name: 'Penutupan & Pengukuhan', schedule: 'Hari 2 · 15:30', isActive: false },
];

export const CONSTRAINTS = {
  usernameMin: 3,
  usernameMax: 40,
  usernamePattern: /^[a-z0-9._-]+$/,
  passwordMin: 6,
  codeMin: 5,
  codeMax: 16,
  codePattern: /^[A-Z0-9-]+$/,
  nameMin: 2,
  nameMax: 100,
  originMax: 100,
  sessionNameMin: 2,
  sessionNameMax: 100,
  scheduleMax: 60,
  eventTitleMax: 100,
  organizerMax: 120,
  locationMax: 120,
  eventDatesMax: 80,
  displayNameMax: 80,
};

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateBadgeCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  }
  return `MKS-${suffix}`;
}

export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, CONSTRAINTS.codeMax);
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, CONSTRAINTS.usernameMax);
}

export function isValidUsername(username: string): boolean {
  return (
    username.length >= CONSTRAINTS.usernameMin &&
    username.length <= CONSTRAINTS.usernameMax &&
    CONSTRAINTS.usernamePattern.test(username)
  );
}

export function usernameToEmail(username: string): string {
  return `${normalizeUsername(username)}@${USERNAME_DOMAIN}`;
}

export function emailToUsername(email?: string | null): string {
  if (!email) return '';
  if (email.endsWith(`@${USERNAME_DOMAIN}`)) {
    return email.slice(0, -(USERNAME_DOMAIN.length + 1));
  }
  return email;
}

export function sanitizeText(raw: string, maxLen: number): string {
  return raw.trim().slice(0, maxLen);
}

export function isValidBadgeCode(code: string): boolean {
  return (
    code.length >= CONSTRAINTS.codeMin &&
    code.length <= CONSTRAINTS.codeMax &&
    CONSTRAINTS.codePattern.test(code)
  );
}

export function formatTimeShort(ts?: Timestamp | Date | null): string {
  if (!ts) return '—';
  const d = ts instanceof Date ? ts : typeof ts.toDate === 'function' ? ts.toDate() : null;
  if (!d) return '—';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

export function getGenderOrgLabel(gender: Gender): string {
  return gender === 'L' ? 'IPNU (L)' : 'IPPNU (P)';
}

