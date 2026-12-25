import {
  CLIENT_MENU_IDS,
  DEFAULT_INSTRUCTOR_MENUS,
  type AdminHierarchyLevel,
  type ClientMenuId,
  type PlatformAdminMember,
  type TeamMember,
} from '../types';

const TEAM_PBKDF2_ITERATIONS = 100_000;
const PROVISIONAL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

export interface WorkspaceHierarchyInfo {
  isOwner: boolean;
  isActiveAdminMember: boolean;
  isAdmin: boolean;
  adminLevel: AdminHierarchyLevel | null;
  isSuperiorAdmin: boolean;
  isLevel2Admin: boolean;
  canPermanentlyDelete: boolean;
  requiresSuperiorApproval: boolean;
  levelLabel: string;
}

export function resolveWorkspaceHierarchy(params: {
  uid?: string | null;
  activeWorkspaceOwnerId?: string | null;
  currentMember?: TeamMember | null;
  isEmailCanonicalOwner?: boolean;
}): WorkspaceHierarchyInfo {
  const uid = String(params.uid || '').trim();
  const ownerId = String(params.activeWorkspaceOwnerId || '').trim();
  const member = params.currentMember || null;

  const isOwner = Boolean(uid && ownerId && (uid === ownerId || params.isEmailCanonicalOwner));
  const isActiveAdminMember = !isOwner && Boolean(member && member.active && member.role === 'admin');
  const memberLevel: AdminHierarchyLevel =
    member?.adminLevel === 'superior' ? 'superior' : 'nivel_2';
  const adminLevel: AdminHierarchyLevel | null = isOwner
    ? 'superior'
    : isActiveAdminMember
      ? memberLevel
      : null;

  const isSuperiorAdmin = isOwner || (isActiveAdminMember && memberLevel === 'superior');
  const isLevel2Admin = isActiveAdminMember && memberLevel === 'nivel_2';
  const isAdmin = isOwner || isActiveAdminMember;

  return {
    isOwner,
    isActiveAdminMember,
    isAdmin,
    adminLevel,
    isSuperiorAdmin,
    isLevel2Admin,
    canPermanentlyDelete: isSuperiorAdmin,
    requiresSuperiorApproval: isLevel2Admin,
    levelLabel: isOwner
      ? 'Administrador Titular (Superior Hierárquico)'
      : isSuperiorAdmin
        ? 'Administrador Superior (Nível 1)'
        : isLevel2Admin
          ? 'Administrador Nível 2 (Subordinado)'
          : member?.role === 'instrutor'
            ? 'Instrutor de Processos'
            : 'Membro da Equipa',
  };
}

export interface PlatformHierarchyInfo {
  isPlatformOwner: boolean;
  isSuperiorAdmin: boolean;
  isLevel2Admin: boolean;
  canPermanentlyDelete: boolean;
  levelLabel: string;
}

export function resolvePlatformHierarchy(params: {
  isPlatformOwner: boolean;
  currentAdminMember?: PlatformAdminMember | null;
}): PlatformHierarchyInfo {
  const member = params.currentAdminMember || null;
  const isOwner = Boolean(params.isPlatformOwner || member?.role === 'owner');
  const isSuperiorAdmin =
    isOwner ||
    Boolean(
      member &&
        member.active &&
        member.role === 'admin' &&
        member.adminLevel !== 'nivel_2'
    );
  const isLevel2Admin =
    !isOwner &&
    Boolean(
      member &&
        member.active &&
        (member.role !== 'admin' || member.adminLevel === 'nivel_2')
    );

  return {
    isPlatformOwner: isOwner,
    isSuperiorAdmin,
    isLevel2Admin,
    canPermanentlyDelete: isSuperiorAdmin,
    levelLabel: isOwner
      ? 'Proprietário da Plataforma'
      : isSuperiorAdmin
        ? 'Admin Superior (Nível 1)'
        : member?.role === 'admin'
          ? 'Admin Nível 2 (Subordinado)'
          : 'Operador SaaS',
  };
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Generates a readable, high-entropy provisional password for an instructor's first login
 * (e.g. "K7mP-9xQ4-R2n"). Avoids visually ambiguous characters (0, O, 1, I, l).
 */
export function generateProvisionalTeamPassword(): string {
  const bytes = new Uint8Array(11);
  crypto.getRandomValues(bytes);
  const chars: string[] = [];
  for (let i = 0; i < bytes.length; i += 1) {
    chars.push(PROVISIONAL_ALPHABET[bytes[i] % PROVISIONAL_ALPHABET.length]);
  }
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 11).join('')}`;
}

/**
 * Derives a 64-character lowercase hex PBKDF2-SHA256 hash (100,000 iterations)
 * scoped to the workspace ownerId and instructor email. Plaintext provisional
 * passwords are never stored in Firestore.
 */
export async function deriveTeamMemberPasswordHash(
  ownerId: string,
  email: string,
  password: string
): Promise<string> {
  const normOwner = String(ownerId || '').trim();
  const normEmail = String(email || '').trim().toLowerCase();
  const normPass = String(password || '').trim();
  if (!normOwner || !normEmail || normPass.length < 6) {
    throw new Error('A senha provisória deve ter pelo menos 6 caracteres.');
  }

  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(normPass),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const salt = encoder.encode(`lexlabora-team-v1:${normOwner}:${normEmail}`);
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: TEAM_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return bytesToHex(new Uint8Array(derivedBits));
}

/**
 * Constant-time verification of a candidate provisional password against the stored hash.
 */
export async function verifyTeamMemberProvisionalPassword(
  ownerId: string,
  email: string,
  candidatePassword: string,
  expectedHash: string
): Promise<boolean> {
  const cleanHash = String(expectedHash || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleanHash)) return false;
  const trimmedCandidate = String(candidatePassword || '').trim();
  if (trimmedCandidate.length < 6) return false;
  try {
    const derived = await deriveTeamMemberPasswordHash(ownerId, email, trimmedCandidate);
    return constantTimeHexEqual(derived, cleanHash);
  } catch {
    return false;
  }
}

/**
 * Normalizes and deduplicates a list of ClientMenuId values against the canonical catalog.
 */
export function sanitizeAllowedMenus(menus: unknown): ClientMenuId[] {
  if (!Array.isArray(menus)) return [];
  const validSet = new Set<string>(CLIENT_MENU_IDS);
  const result: ClientMenuId[] = [];
  for (const item of menus) {
    if (typeof item === 'string' && validSet.has(item) && !result.includes(item as ClientMenuId)) {
      result.push(item as ClientMenuId);
    }
  }
  return result;
}

export const TEAM_MENU_PRESETS: Array<{
  id: string;
  label: string;
  menus: ClientMenuId[];
}> = [
  {
    id: 'all',
    label: 'Todos os Menus',
    menus: [...CLIENT_MENU_IDS],
  },
  {
    id: 'disciplinary',
    label: 'Disciplinar & Follow-up',
    menus: [...DEFAULT_INSTRUCTOR_MENUS],
  },
  {
    id: 'hr_portal',
    label: 'RH & Portal Trabalhador',
    menus: ['inicio', 'base_dados', 'portal_trabalhador', 'documentos', 'relatorios'],
  },
];

/**
 * Builds the canonical invitation link with workspace ID and optional email pre-fill.
 */
export function buildTeamInviteUrl(workspaceOwnerId: string, memberEmail?: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://lexlabora.ai.studio';
  const params = new URLSearchParams();
  params.set('invite', workspaceOwnerId);
  if (memberEmail && memberEmail.includes('@')) {
    params.set('email', memberEmail.trim().toLowerCase());
  }
  return `${origin}/?${params.toString()}`;
}
