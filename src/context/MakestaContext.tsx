import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  getSecondaryAuth,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  ADMIN_EMAIL,
  CONSTRAINTS,
  DEFAULT_EVENT_CONFIG,
  DEFAULT_SESSIONS,
  emailToUsername,
  generateBadgeCode,
  isValidBadgeCode,
  isValidUsername,
  normalizeCode,
  normalizeUsername,
  sanitizeText,
  TOTAL_SESSIONS,
  usernameToEmail,
  type AdminUser,
  type AttendanceMethod,
  type CommitteeMember,
  type EventConfig,
  type Gender,
  type Participant,
  type ParticipantAttendance,
  type Session,
} from '../types/makesta';

export interface ScanResult {
  status: 'success' | 'duplicate' | 'not_found';
  participant?: Participant;
  message: string;
  targetLabel: string;
}

export interface NewParticipantInput {
  code?: string;
  name: string;
  gender: Gender;
  origin: string;
}

interface MakestaContextValue {
  authReady: boolean;
  user: User | null;
  usernameLabel: string;
  isAdmin: boolean;
  isOperator: boolean;
  roleLoading: boolean;
  dataLoading: boolean;
  eventConfig: EventConfig;
  sessions: Session[];
  participants: Participant[];
  participantAttendance: ParticipantAttendance[];
  committeeMembers: CommitteeMember[];
  adminUsers: AdminUser[];
  configExists: boolean;
  signInWithUsername: (username: string, password: string) => Promise<void>;
  createAdminAccount: (username: string, password: string, displayName?: string) => Promise<AdminUser>;
  removeAdminAccount: (uid: string) => Promise<void>;
  changeMyPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  initializeEventDefaults: () => Promise<void>;
  updateEventConfig: (updates: Partial<Pick<EventConfig, 'eventTitle' | 'organizer' | 'eventDates' | 'location'>>) => Promise<void>;
  updateSession: (id: number, name: string, schedule: string) => Promise<void>;
  resetDefaultSessions: () => Promise<void>;
  setActiveSession: (sessionId: number) => Promise<void>;
  addParticipant: (input: NewParticipantInput) => Promise<Participant>;
  bulkImportParticipants: (rows: NewParticipantInput[]) => Promise<{ added: number; skipped: number }>;
  updateParticipant: (code: string, updates: Omit<NewParticipantInput, 'code'>) => Promise<void>;
  deleteParticipant: (code: string) => Promise<void>;
  recordAttendance: (
    rawCode: string,
    sessionId: number,
    method: AttendanceMethod
  ) => Promise<ScanResult>;
  deleteAttendance: (recordId: string) => Promise<void>;
  saveCommitteeMember: (uid: string, displayName: string, active: boolean) => Promise<void>;
  removeCommitteeMember: (uid: string) => Promise<void>;
  lookupParticipantByCode: (rawCode: string) => Promise<Participant | null>;
}

const MakestaContext = createContext<MakestaContextValue | null>(null);

export function formatUserError(err: unknown, fallback = 'Terjadi kesalahan.'): string {
  if (!(err instanceof Error)) return fallback;
  const raw = err.message || '';
  if (raw.startsWith('{') && raw.includes('"error"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error?.toLowerCase().includes('permission')) {
        return 'Izin akses ditolak. Pastikan Anda masuk sebagai Admin terdaftar.';
      }
      if (parsed.error) return parsed.error;
    } catch {
      // Fallback to raw message
    }
  }
  if (raw.toLowerCase().includes('missing or insufficient permissions')) {
    return 'Izin akses ditolak. Pastikan Anda masuk sebagai Admin terdaftar.';
  }
  return raw || fallback;
}

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Login Username/Password belum diaktifkan di Firebase Console. Buka Firebase Console → Authentication → Sign-in method → aktifkan Email/Password.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/user-not-found' ||
    code === 'auth/wrong-password'
  ) {
    return 'Username atau password salah. Pastikan akun sudah dibuat atau periksa kembali ejaan.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Username ini sudah terdaftar. Silakan gunakan tab Masuk atau pilih username lain.';
  }
  if (code === 'auth/weak-password') {
    return 'Password minimal 6 karakter.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Terlalu banyak percobaan gagal. Tunggu sebentar lalu coba lagi.';
  }
  return formatUserError(err, 'Gagal memproses autentikasi.');
}

export function MakestaProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdminDoc, setIsAdminDoc] = useState(false);
  const [isOperatorDoc, setIsOperatorDoc] = useState(false);
  const [roleLoading, setRoleLoading] = useState(false);

  const [eventConfig, setEventConfig] = useState<EventConfig>(DEFAULT_EVENT_CONFIG);
  const [configExists, setConfigExists] = useState(false);
  const [sessions, setSessions] = useState<Session[]>(DEFAULT_SESSIONS);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [participantAttendance, setParticipantAttendance] = useState<ParticipantAttendance[]>([]);
  const [committeeMembers, setCommitteeMembers] = useState<CommitteeMember[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const isEmailAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL
  );
  const isAdmin = isEmailAdmin || isAdminDoc;
  const isOperator = isAdmin || isOperatorDoc;
  const usernameLabel = useMemo(() => {
    if (!user) return '';
    return user.displayName || emailToUsername(user.email) || 'Pengguna';
  }, [user]);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Auth state settled above; role lookup runs below

  // Resolve RBAC documents for signed-in user
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setIsAdminDoc(false);
      setIsOperatorDoc(false);
      setRoleLoading(false);
      return;
    }

    let cancelled = false;
    const resolveRoles = async () => {
      setRoleLoading(true);
      try {
        const [adminSnap, commSnap] = await Promise.all([
          getDoc(doc(db, 'admins', user.uid)),
          getDoc(doc(db, 'committee', user.uid)),
        ]);
        if (cancelled) return;
        setIsAdminDoc(adminSnap.exists());
        setIsOperatorDoc(commSnap.exists() && commSnap.data()?.active === true);
      } catch (err) {
        console.warn('Role lookup failed:', err);
        if (!cancelled) {
          setIsAdminDoc(false);
          setIsOperatorDoc(false);
        }
      } finally {
        if (!cancelled) setRoleLoading(false);
      }
    };

    void resolveRoles();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  // Public event_config listener
  useEffect(() => {
    const ref = doc(db, 'event_config', 'main');
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<EventConfig>;
          const rawSession = Number(data.activeSessionId || 1);
          const safeSession = rawSession >= 1 && rawSession <= TOTAL_SESSIONS ? rawSession : 1;
          setEventConfig({
            eventTitle: data.eventTitle || DEFAULT_EVENT_CONFIG.eventTitle,
            organizer: data.organizer || DEFAULT_EVENT_CONFIG.organizer,
            eventDates: data.eventDates || DEFAULT_EVENT_CONFIG.eventDates,
            location: data.location || DEFAULT_EVENT_CONFIG.location,
            activeSessionId: safeSession,
            totalParticipants: Math.max(0, Number(data.totalParticipants || 0)),
            updatedAt: data.updatedAt,
          });
          setConfigExists(true);
        } else {
          setEventConfig(DEFAULT_EVENT_CONFIG);
          setConfigExists(false);
        }
      },
      (err) => {
        console.warn('Public event_config listener error:', err.message);
      }
    );
    return unsub;
  }, []);

  // Public sessions listener (1-9)
  useEffect(() => {
    const q = query(collection(db, 'sessions'), limit(12));
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          setSessions(DEFAULT_SESSIONS);
          return;
        }
        const loaded: Session[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: Number(data.id),
              name: String(data.name || ''),
              schedule: String(data.schedule || ''),
              isActive: Boolean(data.isActive),
              presentCount: Math.max(0, Number(data.presentCount || 0)),
              ipnuCount: Math.max(0, Number(data.ipnuCount || 0)),
              ippnuCount: Math.max(0, Number(data.ippnuCount || 0)),
            };
          })
          .filter((s) => s.id >= 1 && s.id <= TOTAL_SESSIONS)
          .sort((a, b) => a.id - b.id);

        if (loaded.length > 0) {
          const merged = DEFAULT_SESSIONS.map(
            (def) => loaded.find((l) => l.id === def.id) || def
          );
          setSessions(merged);
        }
      },
      (err) => {
        console.warn('Public sessions listener error:', err.message);
      }
    );
    return unsub;
  }, []);

  // Operator-gated real-time listeners
  useEffect(() => {
    if (!authReady || roleLoading || !user || !isOperator) {
      setParticipants([]);
      setParticipantAttendance([]);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    let readyCount = 0;
    const markReady = () => {
      readyCount += 1;
      if (readyCount >= 2) setDataLoading(false);
    };

    const unsubParticipants = onSnapshot(
      query(collection(db, 'participants'), limit(600)),
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              code: String(data.code || d.id),
              name: String(data.name || ''),
              gender: (data.gender === 'P' ? 'P' : 'L') as Gender,
              origin: String(data.origin || ''),
              createdAt: data.createdAt,
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'id'));
        setParticipants(list);
        markReady();
      },
      (error) => {
        setDataLoading(false);
        console.error('Participants listener error:', error);
      }
    );

    const unsubPartAtt = onSnapshot(
      query(collection(db, 'participant_attendance'), limit(3000)),
      (snap) => {
        const list: ParticipantAttendance[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              participantCode: String(data.participantCode || ''),
              sessionId: Number(data.sessionId),
              recordedBy: String(data.recordedBy || ''),
              method: (data.method === 'manual' ? 'manual' : 'qr') as AttendanceMethod,
              timestamp: data.timestamp,
            };
          })
          .filter((a) => a.sessionId >= 1 && a.sessionId <= TOTAL_SESSIONS);
        setParticipantAttendance(list);
        markReady();
      },
      (error) => {
        setDataLoading(false);
        console.error('Participant attendance listener error:', error);
      }
    );

    return () => {
      unsubParticipants();
      unsubPartAtt();
    };
  }, [authReady, roleLoading, user, isOperator]);

  // Admin-gated operator and admin account lists
  useEffect(() => {
    if (!authReady || roleLoading || !user || !isAdmin) {
      setCommitteeMembers([]);
      setAdminUsers([]);
      return;
    }

    const unsubCommittee = onSnapshot(
      query(collection(db, 'committee'), limit(50)),
      (snap) => {
        const list: CommitteeMember[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            uid: String(data.uid || d.id),
            displayName: String(data.displayName || ''),
            active: Boolean(data.active),
            createdAt: data.createdAt,
          };
        });
        setCommitteeMembers(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'committee');
      }
    );

    const unsubAdmins = onSnapshot(
      query(collection(db, 'admins'), limit(50)),
      (snap) => {
        const list: AdminUser[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              uid: String(data.uid || d.id),
              displayName: String(data.displayName || ''),
              createdAt: data.createdAt,
            };
          })
          .sort((a, b) => a.displayName.localeCompare(b.displayName, 'id'));
        setAdminUsers(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'admins');
      }
    );

    return () => {
      unsubCommittee();
      unsubAdmins();
    };
  }, [authReady, roleLoading, user, isAdmin]);

  const signInWithUsername = useCallback(async (rawUsername: string, password: string) => {
    const clean = normalizeUsername(rawUsername);
    if (!isValidUsername(clean)) {
      throw new Error('Username minimal 3 karakter (huruf kecil, angka, titik, underscore, atau strip).');
    }
    if (password.length < CONSTRAINTS.passwordMin) {
      throw new Error('Password minimal 6 karakter.');
    }
    await signInWithEmailAndPassword(auth, usernameToEmail(clean), password);
  }, []);

  const createAdminAccount = useCallback(
    async (
      rawUsername: string,
      password: string,
      displayName?: string
    ): Promise<AdminUser> => {
      if (!user || !isAdmin) {
        throw new Error('Hanya Admin terdaftar yang dapat mendaftarkan akun Admin baru.');
      }
      const clean = normalizeUsername(rawUsername);
      if (!isValidUsername(clean)) {
        throw new Error('Username minimal 3 karakter (huruf kecil, angka, titik, underscore, atau strip).');
      }
      if (password.length < CONSTRAINTS.passwordMin) {
        throw new Error('Password minimal 6 karakter.');
      }

      const secondaryAuth = getSecondaryAuth();
      const label = sanitizeText(displayName || clean, CONSTRAINTS.displayNameMax) || clean;
      try {
        const cred = await createUserWithEmailAndPassword(
          secondaryAuth,
          usernameToEmail(clean),
          password
        );
        await updateProfile(cred.user, { displayName: label });

        await setDoc(doc(db, 'admins', cred.user.uid), {
          uid: cred.user.uid,
          displayName: label,
          createdAt: serverTimestamp(),
        });

        return { uid: cred.user.uid, displayName: label };
      } finally {
        await signOut(secondaryAuth).catch(() => {});
      }
    },
    [user, isAdmin]
  );

  const removeAdminAccount = useCallback(
    async (uid: string) => {
      if (!user || !isAdmin) {
        throw new Error('Hanya Admin terdaftar yang dapat menghapus akun Admin.');
      }
      if (uid === user.uid) {
        throw new Error('Anda tidak dapat menghapus akses Admin akun yang sedang dipakai.');
      }
      try {
        await deleteDoc(doc(db, 'admins', uid));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `admins/${uid}`);
      }
    },
    [user, isAdmin]
  );

  const changeMyPassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email) {
      throw new Error('Anda belum masuk.');
    }
    if (newPassword.length < CONSTRAINTS.passwordMin) {
      throw new Error('Password baru minimal 6 karakter.');
    }
    const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
    await reauthenticateWithCredential(currentUser, credential);
    await updatePassword(currentUser, newPassword);
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const initializeEventDefaults = useCallback(async () => {
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'event_config', 'main'), {
        eventTitle: DEFAULT_EVENT_CONFIG.eventTitle,
        organizer: DEFAULT_EVENT_CONFIG.organizer,
        eventDates: DEFAULT_EVENT_CONFIG.eventDates || '',
        location: DEFAULT_EVENT_CONFIG.location || '',
        activeSessionId: 1,
        totalParticipants: participants.length,
        updatedAt: serverTimestamp(),
      });
      for (const s of DEFAULT_SESSIONS) {
        const present = participantAttendance.filter((a) => a.sessionId === s.id);
        let ipnu = 0;
        let ippnu = 0;
        for (const a of present) {
          const p = participants.find((item) => item.code === a.participantCode);
          if (p?.gender === 'P') ippnu += 1;
          else if (p?.gender === 'L') ipnu += 1;
        }
        batch.set(doc(db, 'sessions', String(s.id)), {
          id: s.id,
          name: s.name,
          schedule: s.schedule,
          isActive: s.id === 1,
          presentCount: present.length,
          ipnuCount: ipnu,
          ippnuCount: ippnu,
        });
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'event_config/main');
    }
  }, [participants, participantAttendance]);

  const updateEventConfig = useCallback(
    async (
      updates: Partial<Pick<EventConfig, 'eventTitle' | 'organizer' | 'eventDates' | 'location'>>
    ) => {
      try {
        const next = {
          eventTitle:
            sanitizeText(updates.eventTitle ?? eventConfig.eventTitle, CONSTRAINTS.eventTitleMax) ||
            DEFAULT_EVENT_CONFIG.eventTitle,
          organizer:
            sanitizeText(updates.organizer ?? eventConfig.organizer, CONSTRAINTS.organizerMax) ||
            DEFAULT_EVENT_CONFIG.organizer,
          eventDates: sanitizeText(
            updates.eventDates ?? eventConfig.eventDates ?? '',
            CONSTRAINTS.eventDatesMax
          ),
          location: sanitizeText(
            updates.location ?? eventConfig.location ?? '',
            CONSTRAINTS.locationMax
          ),
          activeSessionId:
            eventConfig.activeSessionId >= 1 && eventConfig.activeSessionId <= TOTAL_SESSIONS
              ? eventConfig.activeSessionId
              : 1,
          totalParticipants: participants.length,
          updatedAt: serverTimestamp(),
        };
        await setDoc(doc(db, 'event_config', 'main'), next);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'event_config/main');
      }
    },
    [eventConfig, participants.length]
  );

  const updateSession = useCallback(
    async (id: number, name: string, schedule: string) => {
      if (id < 1 || id > TOTAL_SESSIONS) return;
      const cleanName = sanitizeText(name, CONSTRAINTS.sessionNameMax);
      if (cleanName.length < CONSTRAINTS.sessionNameMin) {
        throw new Error('Nama materi minimal 2 karakter.');
      }
      const cleanSchedule = sanitizeText(schedule, CONSTRAINTS.scheduleMax);
      try {
        const target = sessions.find((s) => s.id === id);
        await setDoc(doc(db, 'sessions', String(id)), {
          id,
          name: cleanName,
          schedule: cleanSchedule,
          isActive: target?.isActive ?? id === eventConfig.activeSessionId,
          presentCount: Math.max(0, target?.presentCount ?? 0),
          ipnuCount: Math.max(0, target?.ipnuCount ?? 0),
          ippnuCount: Math.max(0, target?.ippnuCount ?? 0),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `sessions/${id}`);
      }
    },
    [sessions, eventConfig.activeSessionId]
  );

  const resetDefaultSessions = useCallback(async () => {
    try {
      const batch = writeBatch(db);
      for (const s of DEFAULT_SESSIONS) {
        const existingSession = sessions.find((item) => item.id === s.id);
        batch.set(doc(db, 'sessions', String(s.id)), {
          id: s.id,
          name: s.name,
          schedule: s.schedule,
          isActive: s.id === Math.min(Math.max(eventConfig.activeSessionId, 1), TOTAL_SESSIONS),
          presentCount: Math.max(0, existingSession?.presentCount ?? 0),
          ipnuCount: Math.max(0, existingSession?.ipnuCount ?? 0),
          ippnuCount: Math.max(0, existingSession?.ippnuCount ?? 0),
        });
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'sessions');
    }
  }, [sessions, eventConfig.activeSessionId]);

  const setActiveSession = useCallback(
    async (sessionId: number) => {
      if (sessionId < 1 || sessionId > TOTAL_SESSIONS) return;
      try {
        if (configExists) {
          await updateDoc(doc(db, 'event_config', 'main'), {
            activeSessionId: sessionId,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'event_config', 'main'), {
            eventTitle: eventConfig.eventTitle,
            organizer: eventConfig.organizer,
            eventDates: eventConfig.eventDates || '',
            location: eventConfig.location || '',
            activeSessionId: sessionId,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, 'event_config/main');
      }
    },
    [configExists, eventConfig]
  );

  const addParticipant = useCallback(
    async (input: NewParticipantInput): Promise<Participant> => {
      const name = sanitizeText(input.name, CONSTRAINTS.nameMax);
      if (name.length < CONSTRAINTS.nameMin) {
        throw new Error('Nama lengkap minimal 2 karakter.');
      }
      const gender: Gender = input.gender === 'P' ? 'P' : 'L';
      const origin = sanitizeText(input.origin || '', CONSTRAINTS.originMax);

      let code = input.code ? normalizeCode(input.code) : generateBadgeCode();
      if (!isValidBadgeCode(code)) {
        throw new Error('Format kode tidak valid (5-16 karakter, huruf kapital/angka/tanda hubung).');
      }

      if (participants.some((p) => p.code === code)) {
        if (input.code) {
          throw new Error(`Kode ${code} sudah terdaftar.`);
        }
        let retries = 0;
        while (participants.some((p) => p.code === code) && retries < 10) {
          code = generateBadgeCode();
          retries += 1;
        }
      }

      const created: Participant = { code, name, gender, origin };

      try {
        await setDoc(doc(db, 'participants', code), {
          code,
          name,
          gender,
          origin,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `participants/${code}`);
      }

      // Update local state immediately so the new participant appears right away
      let nextTotal = participants.length + 1;
      setParticipants((prev) => {
        if (prev.some((p) => p.code === created.code)) {
          nextTotal = prev.length;
          return prev;
        }
        const merged = [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'id'));
        nextTotal = merged.length;
        return merged;
      });
      setEventConfig((prev) => ({
        ...prev,
        totalParticipants: Math.max(prev.totalParticipants ?? 0, nextTotal),
      }));

      // Sync public aggregate counter non-blockingly so config issues never roll back participant saves
      if (configExists) {
        void updateDoc(doc(db, 'event_config', 'main'), {
          totalParticipants: nextTotal,
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          console.warn('Warning: gagal memperbarui totalParticipants:', err);
        });
      }

      return created;
    },
    [participants, configExists]
  );

  const bulkImportParticipants = useCallback(
    async (rows: NewParticipantInput[]): Promise<{ added: number; skipped: number }> => {
      const existingCodes = new Set(participants.map((p) => p.code));
      const existingKeys = new Set(
        participants.map((p) => `${p.name.toLowerCase()}|${p.origin.toLowerCase()}`)
      );

      let added = 0;
      let skipped = 0;
      const toInsert: Array<Omit<Participant, 'createdAt'>> = [];

      for (const row of rows) {
        const name = sanitizeText(row.name, CONSTRAINTS.nameMax);
        if (name.length < CONSTRAINTS.nameMin) {
          skipped += 1;
          continue;
        }
        const gender: Gender = row.gender === 'P' ? 'P' : 'L';
        const origin = sanitizeText(row.origin || '', CONSTRAINTS.originMax);
        const dupKey = `${name.toLowerCase()}|${origin.toLowerCase()}`;

        let code = row.code ? normalizeCode(row.code) : '';
        if (code && (!isValidBadgeCode(code) || existingCodes.has(code))) {
          skipped += 1;
          continue;
        }
        if (!code && existingKeys.has(dupKey)) {
          skipped += 1;
          continue;
        }
        if (!code) {
          code = generateBadgeCode();
          while (existingCodes.has(code)) {
            code = generateBadgeCode();
          }
        }
        existingCodes.add(code);
        existingKeys.add(dupKey);
        toInsert.push({ code, name, gender, origin });
      }

      if (toInsert.length === 0) {
        return { added: 0, skipped };
      }

      try {
        for (let i = 0; i < toInsert.length; i += 400) {
          const chunk = toInsert.slice(i, i + 400);
          const batch = writeBatch(db);
          for (const item of chunk) {
            batch.set(doc(db, 'participants', item.code), {
              ...item,
              createdAt: serverTimestamp(),
            });
            added += 1;
          }
          await batch.commit();
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'participants');
      }

      let nextTotal = participants.length + added;
      setParticipants((prev) => {
        const map = new Map<string, Participant>();
        for (const p of prev) map.set(p.code, p);
        for (const item of toInsert) {
          if (!map.has(item.code)) map.set(item.code, item);
        }
        const merged = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id'));
        nextTotal = merged.length;
        return merged;
      });
      setEventConfig((prev) => ({
        ...prev,
        totalParticipants: Math.max(prev.totalParticipants ?? 0, nextTotal),
      }));

      if (configExists) {
        void updateDoc(doc(db, 'event_config', 'main'), {
          totalParticipants: nextTotal,
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          console.warn('Warning: gagal memperbarui totalParticipants:', err);
        });
      }

      return { added, skipped };
    },
    [participants, configExists]
  );

  const updateParticipant = useCallback(
    async (code: string, updates: Omit<NewParticipantInput, 'code'>) => {
      const name = sanitizeText(updates.name, CONSTRAINTS.nameMax);
      if (name.length < CONSTRAINTS.nameMin) {
        throw new Error('Nama lengkap minimal 2 karakter.');
      }
      try {
        await updateDoc(doc(db, 'participants', code), {
          name,
          gender: updates.gender === 'P' ? 'P' : 'L',
          origin: sanitizeText(updates.origin || '', CONSTRAINTS.originMax),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `participants/${code}`);
      }
    },
    []
  );

  const deleteParticipant = useCallback(
    async (code: string) => {
      const target = participants.find((p) => p.code === code);
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'participants', code));
        const affectedSessions = new Set<number>();
        for (const a of participantAttendance) {
          if (a.participantCode === code) {
            batch.delete(doc(db, 'participant_attendance', a.id));
            affectedSessions.add(a.sessionId);
          }
        }
        for (const sId of affectedSessions) {
          const sDoc = sessions.find((s) => s.id === sId);
          const rem = participantAttendance.filter(
            (a) => a.sessionId === sId && a.participantCode !== code
          );
          let ipnu = 0;
          let ippnu = 0;
          for (const r of rem) {
            const rp = participants.find((p) => p.code === r.participantCode);
            if (rp?.gender === 'P') ippnu += 1;
            else if (rp?.gender === 'L') ipnu += 1;
          }
          batch.set(doc(db, 'sessions', String(sId)), {
            id: sId,
            name: sDoc?.name || DEFAULT_SESSIONS[sId - 1].name,
            schedule: sDoc?.schedule || DEFAULT_SESSIONS[sId - 1].schedule,
            isActive: sDoc?.isActive ?? sId === eventConfig.activeSessionId,
            presentCount: rem.length,
            ipnuCount: ipnu,
            ippnuCount: ippnu,
          });
        }
        if (configExists && target) {
          batch.update(doc(db, 'event_config', 'main'), {
            totalParticipants: Math.max(0, participants.length - 1),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `participants/${code}`);
      }
    },
    [participants, participantAttendance, sessions, configExists, eventConfig.activeSessionId]
  );

  const recordAttendance = useCallback(
    async (
      rawCode: string,
      sessionId: number,
      method: AttendanceMethod
    ): Promise<ScanResult> => {
      const code = normalizeCode(rawCode);
      const targetLabel = `Sesi ${sessionId}`;

      // Public kiosk QR check-in flow (no login required for valid MKS-XXXXXX participant badges)
      if (!user || !isOperator) {
        if (!/^MKS-[A-Z0-9]{6}$/.test(code)) {
          return {
            status: 'not_found',
            message: `Format kode "${code || rawCode}" tidak dikenali. Gunakan kode kartu MKS-XXXXXX.`,
            targetLabel,
          };
        }

        const pSnap = await getDoc(doc(db, 'participants', code));
        if (!pSnap.exists()) {
          return {
            status: 'not_found',
            message: `Kode "${code}" tidak ditemukan dalam daftar peserta.`,
            targetLabel,
          };
        }
        const pData = pSnap.data();
        const person: Participant = {
          code: String(pData.code || pSnap.id),
          name: String(pData.name || ''),
          gender: (pData.gender === 'P' ? 'P' : 'L') as Gender,
          origin: String(pData.origin || ''),
          createdAt: pData.createdAt,
        };

        const recordId = `${code}_S${sessionId}`;
        const sessionRef = doc(db, 'sessions', String(sessionId));

        for (let attempt = 0; attempt < 2; attempt++) {
          const sSnap = await getDoc(sessionRef);
          const sData = sSnap.exists() ? sSnap.data() : null;
          const hasCounters = Boolean(
            sData &&
              typeof sData.presentCount === 'number' &&
              typeof sData.ipnuCount === 'number' &&
              typeof sData.ippnuCount === 'number'
          );
          const basePresent = hasCounters ? Number(sData!.presentCount) : 0;
          const baseIpnu = hasCounters ? Number(sData!.ipnuCount) : 0;
          const baseIppnu = hasCounters ? Number(sData!.ippnuCount) : 0;

          try {
            const batch = writeBatch(db);
            batch.set(doc(db, 'participant_attendance', recordId), {
              participantCode: code,
              sessionId,
              recordedBy: 'kiosk-qr',
              method,
              timestamp: serverTimestamp(),
            });
            if (hasCounters) {
              batch.update(sessionRef, {
                presentCount: basePresent + 1,
                ipnuCount: baseIpnu + (person.gender === 'L' ? 1 : 0),
                ippnuCount: baseIppnu + (person.gender === 'P' ? 1 : 0),
              });
            }
            await batch.commit();
            return {
              status: 'success',
              participant: person,
              targetLabel,
              message: `Kehadiran ${person.name} berhasil dicatat (${targetLabel}).`,
            };
          } catch (error) {
            const errCode = (error as { code?: string })?.code || '';
            if (errCode === 'permission-denied' || errCode === 'already-exists') {
              if (hasCounters && attempt === 0) {
                const retrySnap = await getDoc(sessionRef);
                const freshPresent = retrySnap.exists() ? Number(retrySnap.data().presentCount) : basePresent;
                if (freshPresent !== basePresent) {
                  continue;
                }
              }
              return {
                status: 'duplicate',
                participant: person,
                targetLabel,
                message: `${person.name} sudah tercatat hadir pada ${targetLabel}.`,
              };
            }
            handleFirestoreError(error, OperationType.CREATE, `participant_attendance/${recordId}`);
          }
        }

        return {
          status: 'duplicate',
          participant: person,
          targetLabel,
          message: `${person.name} sudah tercatat hadir pada ${targetLabel}.`,
        };
      }

      const person = participants.find((p) => p.code === code);
      if (!person) {
        return {
          status: 'not_found',
          message: `Kode "${code || rawCode}" tidak ditemukan dalam daftar peserta.`,
          targetLabel,
        };
      }

      const recordId = `${code}_S${sessionId}`;
      if (participantAttendance.some((a) => a.id === recordId)) {
        return {
          status: 'duplicate',
          participant: person,
          targetLabel,
          message: `${person.name} sudah tercatat hadir pada ${targetLabel}.`,
        };
      }
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'participant_attendance', recordId), {
          participantCode: code,
          sessionId,
          recordedBy: user.uid,
          method,
          timestamp: serverTimestamp(),
        });
        const sDoc = sessions.find((s) => s.id === sessionId);
        const existingForSession = participantAttendance.filter((a) => a.sessionId === sessionId);
        let ipnu = person.gender === 'L' ? 1 : 0;
        let ippnu = person.gender === 'P' ? 1 : 0;
        for (const a of existingForSession) {
          const ap = participants.find((p) => p.code === a.participantCode);
          if (ap?.gender === 'P') ippnu += 1;
          else if (ap?.gender === 'L') ipnu += 1;
        }
        batch.set(doc(db, 'sessions', String(sessionId)), {
          id: sessionId,
          name: sDoc?.name || DEFAULT_SESSIONS[sessionId - 1].name,
          schedule: sDoc?.schedule || DEFAULT_SESSIONS[sessionId - 1].schedule,
          isActive: sDoc?.isActive ?? sessionId === eventConfig.activeSessionId,
          presentCount: existingForSession.length + 1,
          ipnuCount: ipnu,
          ippnuCount: ippnu,
        });
        await batch.commit();
        return {
          status: 'success',
          participant: person,
          targetLabel,
          message: `Kehadiran ${person.name} berhasil dicatat (${targetLabel}).`,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `participant_attendance/${recordId}`);
      }
    },
    [user, isOperator, participants, participantAttendance, sessions, eventConfig.activeSessionId]
  );

  const deleteAttendance = useCallback(
    async (recordId: string) => {
      const target = participantAttendance.find((a) => a.id === recordId);
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'participant_attendance', recordId));
        if (target) {
          const sId = target.sessionId;
          const sDoc = sessions.find((s) => s.id === sId);
          const remaining = participantAttendance.filter(
            (a) => a.sessionId === sId && a.id !== recordId
          );
          let ipnu = 0;
          let ippnu = 0;
          for (const a of remaining) {
            const ap = participants.find((p) => p.code === a.participantCode);
            if (ap?.gender === 'P') ippnu += 1;
            else if (ap?.gender === 'L') ipnu += 1;
          }
          batch.set(doc(db, 'sessions', String(sId)), {
            id: sId,
            name: sDoc?.name || DEFAULT_SESSIONS[sId - 1].name,
            schedule: sDoc?.schedule || DEFAULT_SESSIONS[sId - 1].schedule,
            isActive: sDoc?.isActive ?? sId === eventConfig.activeSessionId,
            presentCount: remaining.length,
            ipnuCount: ipnu,
            ippnuCount: ippnu,
          });
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `participant_attendance/${recordId}`);
      }
    },
    [participantAttendance, participants, sessions, eventConfig.activeSessionId]
  );

  const saveCommitteeMember = useCallback(
    async (uid: string, displayName: string, active: boolean) => {
      const cleanUid = uid.trim();
      const cleanName = sanitizeText(displayName, CONSTRAINTS.displayNameMax);
      if (!cleanUid || cleanName.length < 2) {
        throw new Error('UID dan nama operator wajib diisi (nama minimal 2 karakter).');
      }
      try {
        await setDoc(doc(db, 'committee', cleanUid), {
          uid: cleanUid,
          displayName: cleanName,
          active,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `committee/${cleanUid}`);
      }
    },
    []
  );

  const removeCommitteeMember = useCallback(async (uid: string) => {
    try {
      await deleteDoc(doc(db, 'committee', uid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `committee/${uid}`);
    }
  }, []);

  const lookupParticipantByCode = useCallback(async (rawCode: string): Promise<Participant | null> => {
    const code = normalizeCode(rawCode);
    if (!isValidBadgeCode(code)) return null;
    try {
      const snap = await getDoc(doc(db, 'participants', code));
      if (!snap.exists()) return null;
      const data = snap.data();
      return {
        code: String(data.code || snap.id),
        name: String(data.name || ''),
        gender: (data.gender === 'P' ? 'P' : 'L') as Gender,
        origin: String(data.origin || ''),
        createdAt: data.createdAt,
      };
    } catch (error) {
      console.warn('Lookup failed:', error);
      return null;
    }
  }, []);

  const value = useMemo<MakestaContextValue>(
    () => ({
      authReady,
      user,
      usernameLabel,
      isAdmin,
      isOperator,
      roleLoading,
      dataLoading,
      eventConfig,
      sessions,
      participants,
      participantAttendance,
      committeeMembers,
      adminUsers,
      configExists,
      signInWithUsername,
      createAdminAccount,
      removeAdminAccount,
      changeMyPassword,
      signOutUser,
      initializeEventDefaults,
      updateEventConfig,
      updateSession,
      resetDefaultSessions,
      setActiveSession,
      addParticipant,
      bulkImportParticipants,
      updateParticipant,
      deleteParticipant,
      recordAttendance,
      deleteAttendance,
      saveCommitteeMember,
      removeCommitteeMember,
      lookupParticipantByCode,
    }),
    [
      authReady,
      user,
      usernameLabel,
      isAdmin,
      isOperator,
      roleLoading,
      dataLoading,
      eventConfig,
      sessions,
      participants,
      participantAttendance,
      committeeMembers,
      adminUsers,
      configExists,
      signInWithUsername,
      createAdminAccount,
      removeAdminAccount,
      changeMyPassword,
      signOutUser,
      initializeEventDefaults,
      updateEventConfig,
      updateSession,
      resetDefaultSessions,
      setActiveSession,
      addParticipant,
      bulkImportParticipants,
      updateParticipant,
      deleteParticipant,
      recordAttendance,
      deleteAttendance,
      saveCommitteeMember,
      removeCommitteeMember,
      lookupParticipantByCode,
    ]
  );

  return <MakestaContext.Provider value={value}>{children}</MakestaContext.Provider>;
}

export function useMakesta(): MakestaContextValue {
  const ctx = useContext(MakestaContext);
  if (!ctx) throw new Error('useMakesta must be used inside MakestaProvider');
  return ctx;
}
