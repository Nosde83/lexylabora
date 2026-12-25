import { useEffect, useState } from 'react';
import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { AppLanguage } from './types';
import { toAngolaPreAO90 } from './utils/ptAngolaOrthography';

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;

function createFirestoreInstance(): Firestore {
  const settings = {
    experimentalAutoDetectLongPolling: true,
    localCache: memoryLocalCache(),
  };
  try {
    return firestoreDatabaseId
      ? initializeFirestore(app, settings, firestoreDatabaseId)
      : initializeFirestore(app, settings);
  } catch {
    return firestoreDatabaseId ? getFirestore(app, firestoreDatabaseId) : getFirestore(app);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);

// Sensitive Google Workspace scopes requested ONLY on-demand when user explicitly connects Gmail/Drive
export const SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/drive.file',
];

// Base Google Sign-In provider (OpenID / email / profile only — avoids blocking login behind sensitive Workspace scopes)
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Persistent Google Workspace OAuth connection store (client-side only, never cleared by token expiry)
const WORKSPACE_OAUTH_STORAGE_PREFIX = 'lexlabora_workspace_oauth_v1:';
const WORKSPACE_OAUTH_ACTIVE_KEY = 'lexlabora_workspace_oauth_active_v1';
const WORKSPACE_TOKEN_TTL_MS = 55 * 60 * 1000;

export interface WorkspaceOAuthState {
  connected: boolean;
  accessToken: string | null;
  expiresAtMs: number;
  email: string;
  uid: string;
  connectedAtIso: string;
}

const EMPTY_WORKSPACE_OAUTH_STATE: WorkspaceOAuthState = {
  connected: false,
  accessToken: null,
  expiresAtMs: 0,
  email: '',
  uid: '',
  connectedAtIso: '',
};

const workspaceOAuthListeners = new Set<() => void>();

function notifyWorkspaceOAuthListeners(): void {
  workspaceOAuthListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore subscriber callback error
    }
  });
}

function readStoredWorkspaceRecord(storageKey: string): WorkspaceOAuthState | null {
  if (typeof window === 'undefined' || !storageKey) return null;
  try {
    const raw = window.localStorage.getItem(`${WORKSPACE_OAUTH_STORAGE_PREFIX}${storageKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceOAuthState>;
    if (!parsed || parsed.connected !== true) return null;
    return {
      connected: true,
      accessToken: typeof parsed.accessToken === 'string' && parsed.accessToken ? parsed.accessToken : null,
      expiresAtMs: typeof parsed.expiresAtMs === 'number' && Number.isFinite(parsed.expiresAtMs) ? parsed.expiresAtMs : 0,
      email: typeof parsed.email === 'string' ? parsed.email.trim().toLowerCase() : '',
      uid: typeof parsed.uid === 'string' ? parsed.uid.trim() : '',
      connectedAtIso: typeof parsed.connectedAtIso === 'string' ? parsed.connectedAtIso : '',
    };
  } catch {
    return null;
  }
}

function loadInitialWorkspaceOAuthState(): WorkspaceOAuthState {
  if (typeof window === 'undefined') return { ...EMPTY_WORKSPACE_OAUTH_STATE };
  try {
    const activeKey = window.localStorage.getItem(WORKSPACE_OAUTH_ACTIVE_KEY);
    if (activeKey) {
      const rec = readStoredWorkspaceRecord(activeKey);
      if (rec) return rec;
    }
  } catch {
    // ignore storage errors
  }
  return { ...EMPTY_WORKSPACE_OAUTH_STATE };
}

let cachedWorkspaceState: WorkspaceOAuthState = loadInitialWorkspaceOAuthState();

function persistWorkspaceOAuthState(next: WorkspaceOAuthState): void {
  cachedWorkspaceState = next;
  if (typeof window !== 'undefined') {
    try {
      const keysToWrite = new Set<string>();
      if (next.uid) keysToWrite.add(`uid:${next.uid}`);
      if (next.email) keysToWrite.add(`email:${next.email.toLowerCase()}`);
      if (auth.currentUser?.uid) keysToWrite.add(`uid:${auth.currentUser.uid}`);
      if (auth.currentUser?.email) keysToWrite.add(`email:${auth.currentUser.email.trim().toLowerCase()}`);
      if (keysToWrite.size === 0) keysToWrite.add('default');

      const primaryKey = next.uid
        ? `uid:${next.uid}`
        : auth.currentUser?.uid
          ? `uid:${auth.currentUser.uid}`
          : next.email
            ? `email:${next.email.toLowerCase()}`
            : 'default';

      const payload = JSON.stringify(next);
      keysToWrite.forEach((k) => {
        window.localStorage.setItem(`${WORKSPACE_OAUTH_STORAGE_PREFIX}${k}`, payload);
      });
      window.localStorage.setItem(WORKSPACE_OAUTH_ACTIVE_KEY, primaryKey);
    } catch {
      // ignore storage quota errors
    }
  }
  notifyWorkspaceOAuthListeners();
}

function resolveWorkspaceStateForUser(user: User | null): WorkspaceOAuthState {
  if (!user) return { ...EMPTY_WORKSPACE_OAUTH_STATE };
  const uidRecord = user.uid ? readStoredWorkspaceRecord(`uid:${user.uid}`) : null;
  if (uidRecord) return uidRecord;
  const emailLower = (user.email || '').trim().toLowerCase();
  const emailRecord = emailLower ? readStoredWorkspaceRecord(`email:${emailLower}`) : null;
  if (emailRecord) return emailRecord;
  return { ...EMPTY_WORKSPACE_OAUTH_STATE };
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedWorkspaceState = { ...EMPTY_WORKSPACE_OAUTH_STATE };
    notifyWorkspaceOAuthListeners();
    return;
  }
  const restored = resolveWorkspaceStateForUser(user);
  cachedWorkspaceState = restored;
  if (typeof window !== 'undefined' && restored.connected) {
    try {
      const primaryKey = user.uid
        ? `uid:${user.uid}`
        : user.email
          ? `email:${user.email.trim().toLowerCase()}`
          : 'default';
      window.localStorage.setItem(WORKSPACE_OAUTH_ACTIVE_KEY, primaryKey);
    } catch {
      // ignore storage errors
    }
  }
  notifyWorkspaceOAuthListeners();
});

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (ev) => {
    if (
      ev.key &&
      (ev.key.startsWith(WORKSPACE_OAUTH_STORAGE_PREFIX) || ev.key === WORKSPACE_OAUTH_ACTIVE_KEY)
    ) {
      cachedWorkspaceState = auth.currentUser
        ? resolveWorkspaceStateForUser(auth.currentUser)
        : loadInitialWorkspaceOAuthState();
      notifyWorkspaceOAuthListeners();
    }
  });
}

const REMEMBER_ME_PREF_KEY = 'lexlabora_remember_session_v1';

export function readRememberSessionPreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const val = window.localStorage.getItem(REMEMBER_ME_PREF_KEY);
    if (val === '0' || val === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export async function applyAuthPersistence(rememberMe: boolean): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(REMEMBER_ME_PREF_KEY, rememberMe ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }
  try {
    await setPersistence(
      auth,
      rememberMe ? browserLocalPersistence : browserSessionPersistence
    );
  } catch {
    // fallback silently if browser restricts persistence mode
  }
}

export async function signInWithGoogleWorkspace(rememberMe = true): Promise<{
  user: User;
  accessToken: string | null;
}> {
  await applyAuthPersistence(rememberMe);
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const restored = resolveWorkspaceStateForUser(result.user);
  cachedWorkspaceState = restored;
  notifyWorkspaceOAuthListeners();
  return { user: result.user, accessToken: restored.accessToken ?? credential?.accessToken ?? null };
}

export async function registerWithEmail(
  fullName: string,
  email: string,
  password: string,
  rememberMe = true
): Promise<{ user: User; verificationEmailSent: boolean }> {
  await applyAuthPersistence(rememberMe);
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = fullName.trim();
  const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  if (cleanName) {
    try {
      await updateProfile(result.user, { displayName: cleanName });
    } catch {
      // Non-fatal: displayName can be updated later
    }
  }
  let verificationEmailSent = false;
  try {
    await sendEmailVerification(result.user);
    verificationEmailSent = true;
  } catch {
    verificationEmailSent = false;
  }
  return { user: result.user, verificationEmailSent };
}

export async function signInWithEmail(
  email: string,
  password: string,
  rememberMe = true
): Promise<User> {
  await applyAuthPersistence(rememberMe);
  const result = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  return result.user;
}

export async function resetPasswordByEmail(email: string): Promise<void> {
  auth.languageCode = 'pt';
  const cleanEmail = email.trim().toLowerCase();
  try {
    await sendPasswordResetEmail(auth, cleanEmail, {
      url: typeof window !== 'undefined' ? window.location.origin : 'https://lexlabora.ai.studio',
      handleCodeInApp: false,
    });
  } catch {
    // Fallback without actionCodeSettings in case domain isn't allowlisted in Firebase Auth yet
    await sendPasswordResetEmail(auth, cleanEmail);
  }
}

/**
 * Updates or links a personal Email/Password credential on the currently authenticated
 * Firebase Auth user during an instructor's mandatory first-login password setup.
 * Gracefully handles Google-only sessions or recent-login constraints without blocking activation.
 */
export async function applyNewPersonalPassword(
  user: User,
  newPassword: string
): Promise<{ authPasswordUpdated: boolean; note?: string }> {
  const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
  try {
    if (hasPasswordProvider) {
      await updatePassword(user, newPassword);
      return { authPasswordUpdated: true };
    }
    if (user.email) {
      const cred = EmailAuthProvider.credential(user.email, newPassword);
      await linkWithCredential(user, cred);
      return { authPasswordUpdated: true };
    }
    return { authPasswordUpdated: false };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/provider-already-linked') {
      try {
        await updatePassword(user, newPassword);
        return { authPasswordUpdated: true };
      } catch {
        return { authPasswordUpdated: false };
      }
    }
    return {
      authPasswordUpdated: false,
      note:
        code === 'auth/requires-recent-login'
          ? 'A sua conta manteve a sessão Google activa; caso pretenda alterar a senha do fornecedor de e-mail, utilize a opção de recuperação nas Definições.'
          : undefined,
    };
  }
}

export async function resendVerificationEmail(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function refreshCurrentUserVerification(): Promise<{
  verified: boolean;
  user: User | null;
}> {
  const current = auth.currentUser;
  if (!current) return { verified: false, user: null };
  await current.reload();
  const refreshed = auth.currentUser;
  if (refreshed?.emailVerified) {
    await refreshed.getIdToken(true);
    return { verified: true, user: refreshed };
  }
  return { verified: false, user: refreshed };
}

export function formatFirebaseAuthError(error: unknown, language: AppLanguage = 'pt-ao'): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const raw = error instanceof Error ? error.message : String(error || '');
  const combined = `${code} ${raw}`.toLowerCase();

  const isEn = language === 'en';
  const isFr = language === 'fr';
  const isEs = language === 'es';
  const ptOut = (msg: string) => (language === 'pt-ao' ? toAngolaPreAO90(msg) : msg);

  if (combined.includes('auth/email-already-in-use')) {
    if (isEn) return 'This email address is already registered. Sign in or reset your password.';
    if (isFr) return 'Cette adresse e-mail est déjà enregistrée. Connectez-vous ou réinitialisez le mot de passe.';
    if (isEs) return 'Este correo ya está registrado. Inicie sesión o restablezca su contraseña.';
    return ptOut('Este endereço de e-mail já está registado. Inicie sessão ou recupere a sua palavra-passe.');
  }
  if (
    combined.includes('auth/invalid-credential') ||
    combined.includes('auth/wrong-password') ||
    combined.includes('auth/user-not-found')
  ) {
    if (isEn) return 'Invalid email or password. Please check your credentials and try again.';
    if (isFr) return 'E-mail ou mot de passe incorrect. Vérifiez vos identifiants et réessayez.';
    if (isEs) return 'Correo o contraseña incorrectos. Verifique sus credenciales e inténtelo de nuevo.';
    return ptOut('E-mail ou palavra-passe incorretos. Verifique os seus dados e tente novamente.');
  }
  if (combined.includes('auth/invalid-email')) {
    if (isEn) return 'Please enter a valid email address.';
    if (isFr) return 'Veuillez saisir une adresse e-mail valide.';
    if (isEs) return 'Por favor, introduzca un correo electrónico válido.';
    return ptOut('Por favor, introduza um endereço de e-mail válido.');
  }
  if (combined.includes('auth/weak-password')) {
    if (isEn) return 'Password must be at least 6 characters long.';
    if (isFr) return 'Le mot de passe doit contenir au moins 6 caractères.';
    if (isEs) return 'La contraseña debe tener al menos 6 caracteres.';
    return ptOut('A palavra-passe deve ter pelo menos 6 caracteres.');
  }
  if (combined.includes('auth/too-many-requests')) {
    if (isEn) return 'Too many attempts. Please wait a few minutes and try again.';
    if (isFr) return 'Trop de tentatives. Veuillez patienter quelques minutes et réessayer.';
    if (isEs) return 'Demasiados intentos. Espere unos minutos e inténtelo de nuevo.';
    return ptOut('Demasiadas tentativas seguidas. Aguarde alguns minutos e tente novamente.');
  }
  if (combined.includes('auth/operation-not-allowed')) {
    if (isEn) {
      return 'Email/Password sign-in is not yet enabled in the Firebase Console (Authentication → Sign-in method → Email/Password).';
    }
    if (isFr) {
      return 'La connexion par E-mail/Mot de passe n’est pas encore activée dans Firebase Console (Authentication → Sign-in method).';
    }
    if (isEs) {
      return 'El inicio de sesión con Correo/Contraseña aún no está habilitado en Firebase Console (Authentication → Sign-in method).';
    }
    return ptOut('O registo por E-mail/Palavra-passe ainda não está ativo na Consola do Firebase (Authentication → Sign-in method → Email/Password).');
  }
  if (combined.includes('auth/popup-closed-by-user') || combined.includes('auth/cancelled-popup-request')) {
    if (isEn) return 'Google sign-in window was closed before completing.';
    if (isFr) return 'La fenêtre de connexion Google a été fermée avant la fin.';
    if (isEs) return 'La ventana de inicio de sesión con Google se cerró antes de completar.';
    return ptOut('A janela de autenticação Google foi fechada antes de concluir.');
  }
  if (combined.includes('auth/popup-blocked')) {
    if (isEn) return 'Pop-up blocked by browser. Please allow pop-ups or sign in using Email & Password.';
    if (isFr) return 'Fenêtre bloquée par le navigateur. Autorisez les pop-ups ou utilisez E-mail et mot de passe.';
    if (isEs) return 'Ventana emergente bloqueada. Permita pop-ups o use Correo y contraseña.';
    return ptOut('Janela bloqueada pelo navegador. Permita pop-ups ou utilize E-mail e palavra-passe.');
  }
  if (combined.includes('auth/account-exists-with-different-credential')) {
    if (isEn) return 'An account already exists with this email using a different sign-in method.';
    if (isFr) return 'Un compte existe déjà avec cet e-mail via une autre méthode de connexion.';
    if (isEs) return 'Ya existe una cuenta con este correo mediante otro método de acceso.';
    return ptOut('Já existe uma conta associada a este e-mail com outro método de acesso.');
  }
  if (combined.includes('auth/network-request-failed')) {
    if (isEn) return 'Network error. Please check your internet connection and try again.';
    if (isFr) return 'Erreur réseau. Vérifiez votre connexion Internet et réessayez.';
    if (isEs) return 'Error de red. Verifique su conexión a Internet e inténtelo de nuevo.';
    return ptOut('Sem ligação de rede. Verifique a sua internet e tente novamente.');
  }
  if (isEn) return 'Unable to complete authentication. Please try again.';
  if (isFr) return 'Impossible de terminer l’authentification. Veuillez réessayer.';
  if (isEs) return 'No se pudo completar la autenticación. Inténtelo de nuevo.';
  return ptOut('Não foi possível concluir a autenticação. Tente novamente.');
}

function hasFreshToken(state: WorkspaceOAuthState): boolean {
  return Boolean(
    state.connected &&
      state.accessToken &&
      state.expiresAtMs > Date.now() + 30_000
  );
}

export function isGoogleWorkspaceConnected(): boolean {
  return Boolean(cachedWorkspaceState.connected);
}

export function getWorkspaceOAuthState(): WorkspaceOAuthState {
  return cachedWorkspaceState;
}

export function subscribeGoogleWorkspaceConnection(listener: () => void): () => void {
  workspaceOAuthListeners.add(listener);
  return () => {
    workspaceOAuthListeners.delete(listener);
  };
}

export function useGoogleWorkspaceConnected(): boolean {
  const [connected, setConnected] = useState<boolean>(() => isGoogleWorkspaceConnected());
  useEffect(() => {
    setConnected(isGoogleWorkspaceConnected());
    return subscribeGoogleWorkspaceConnection(() => {
      setConnected(isGoogleWorkspaceConnected());
    });
  }, []);
  return connected;
}

export function useGoogleWorkspaceConnection(): WorkspaceOAuthState {
  const [state, setState] = useState<WorkspaceOAuthState>(() => getWorkspaceOAuthState());
  useEffect(() => {
    setState(getWorkspaceOAuthState());
    return subscribeGoogleWorkspaceConnection(() => {
      setState(getWorkspaceOAuthState());
    });
  }, []);
  return state;
}

export async function authorizeGoogleWorkspace(
  loginHint?: string,
  options?: { forceConsent?: boolean; silentRenewal?: boolean }
): Promise<{
  user: User;
  accessToken: string | null;
}> {
  const effectiveHint =
    (loginHint && loginHint.includes('@') ? loginHint.trim() : '') ||
    cachedWorkspaceState.email ||
    auth.currentUser?.email ||
    '';

  const runPopup = async (promptMode: 'none' | 'select_account' | 'consent') => {
    const consentProvider = new GoogleAuthProvider();
    SCOPES.forEach((scope) => consentProvider.addScope(scope));
    const customParams: Record<string, string> = { prompt: promptMode };
    if (effectiveHint && effectiveHint.includes('@')) {
      customParams.login_hint = effectiveHint;
    }
    consentProvider.setCustomParameters(customParams);
    return signInWithPopup(auth, consentProvider);
  };

  let result;
  if (options?.silentRenewal && !options?.forceConsent) {
    try {
      result = await runPopup('none');
    } catch {
      result = await runPopup('select_account');
    }
  } else {
    result = await runPopup(options?.forceConsent ? 'consent' : 'select_account');
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken ?? null;
  if (token) {
    const connectedEmail = (result.user.email || effectiveHint || '').trim().toLowerCase();
    persistWorkspaceOAuthState({
      connected: true,
      accessToken: token,
      expiresAtMs: Date.now() + WORKSPACE_TOKEN_TTL_MS,
      email: connectedEmail,
      uid: result.user.uid || auth.currentUser?.uid || '',
      connectedAtIso: cachedWorkspaceState.connectedAtIso || new Date().toISOString(),
    });
  }
  return { user: result.user, accessToken: token };
}

export async function ensureWorkspaceGmailToken(
  loginHint?: string,
  interactive = true
): Promise<string | null> {
  if (hasFreshToken(cachedWorkspaceState)) {
    return cachedWorkspaceState.accessToken;
  }
  if (!interactive) {
    return null;
  }
  const res = await authorizeGoogleWorkspace(loginHint, {
    silentRenewal: cachedWorkspaceState.connected,
  });
  return res.accessToken;
}

export function getCachedWorkspaceToken(): string | null {
  if (hasFreshToken(cachedWorkspaceState)) {
    return cachedWorkspaceState.accessToken;
  }
  return null;
}

export function getCachedGmailToken(): string | null {
  return getCachedWorkspaceToken();
}

export function clearCachedWorkspaceToken(): void {
  if (cachedWorkspaceState.connected) {
    persistWorkspaceOAuthState({
      ...cachedWorkspaceState,
      accessToken: null,
      expiresAtMs: 0,
    });
  } else {
    cachedWorkspaceState = { ...EMPTY_WORKSPACE_OAUTH_STATE };
    notifyWorkspaceOAuthListeners();
  }
}

export function disconnectGoogleWorkspace(): void {
  const prev = cachedWorkspaceState;
  cachedWorkspaceState = { ...EMPTY_WORKSPACE_OAUTH_STATE };
  if (typeof window !== 'undefined') {
    try {
      const keysToRemove = new Set<string>(['default']);
      if (prev.uid) keysToRemove.add(`uid:${prev.uid}`);
      if (prev.email) keysToRemove.add(`email:${prev.email.toLowerCase()}`);
      if (auth.currentUser?.uid) keysToRemove.add(`uid:${auth.currentUser.uid}`);
      if (auth.currentUser?.email) {
        keysToRemove.add(`email:${auth.currentUser.email.trim().toLowerCase()}`);
      }
      keysToRemove.forEach((k) => {
        window.localStorage.removeItem(`${WORKSPACE_OAUTH_STORAGE_PREFIX}${k}`);
      });
      window.localStorage.removeItem(WORKSPACE_OAUTH_ACTIVE_KEY);
    } catch {
      // ignore storage errors
    }
  }
  notifyWorkspaceOAuthListeners();
}

export async function signOutAndClearToken(): Promise<void> {
  cachedWorkspaceState = { ...EMPTY_WORKSPACE_OAUTH_STATE };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(WORKSPACE_OAUTH_ACTIVE_KEY);
      window.sessionStorage.removeItem('lexlabora_2fa_verified_uid');
      window.localStorage.removeItem('lexlabora_2fa_verified_persisted_v1');
    } catch {
      // ignore storage restrictions
    }
  }
  notifyWorkspaceOAuthListeners();
  await signOut(auth);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function reportFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): string {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const errInfo: FirestoreErrorInfo = {
    error: rawMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));

  const combined = `${code} ${rawMessage}`.toLowerCase();
  if (combined.includes('permission-denied') || combined.includes('missing or insufficient permissions')) {
    return 'Sem permissão para concluir esta operação. Verifique o seu perfil ou se o registo está arquivado.';
  }
  if (
    combined.includes('unavailable') ||
    combined.includes('offline') ||
    combined.includes('network') ||
    combined.includes('failed to fetch')
  ) {
    return 'Ligação ao servidor de dados indisponível. Verifique a sua ligação à internet e tente novamente.';
  }
  if (combined.includes('not-found')) {
    return 'O registo selecionado já não existe ou foi removido.';
  }
  if (combined.includes('resource-exhausted') || combined.includes('quota')) {
    return 'Limite temporário de pedidos atingido. Aguarde alguns instantes e tente novamente.';
  }
  if (combined.includes('invalid-argument') || combined.includes('failed-precondition')) {
    return 'Dados inválidos ou estado do registo incompatível com esta ação. Reveja os campos preenchidos.';
  }
  return 'Não foi possível guardar os dados neste momento. Tente novamente.';
}

