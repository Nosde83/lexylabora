/**
 * Removes trailing duplicate signature blocks / signatory name-role footers from
 * document body text whenever the rendered A4 sheet, PDF, or DOCX already prints
 * the official structured signatory block (Primary Signatory + Stamp + Worker Receipt
 * + Additional Co-Signatories).
 *
 * Ensures every signatory is identified strictly ONCE per emitted document — both
 * for newly generated documents and previously saved Firestore documents.
 */

export interface SignatureSanitizerContext {
  signerName?: string;
  signerRole?: string;
  companyName?: string;
  companyLegalRep?: string;
  companyLegalRepRole?: string;
  employeeName?: string;
}

function normalizeForMatch(raw: string): string {
  return raw
    .replace(/[*_`~#>]/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\bc([ct])/gi, '$1') // Align Pre-AO90 (direccao/director) with AO90 (direcao/diretor)
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const TRAILING_SIGNATURE_SECTION_HEADING_RE =
  /^(?:tomada\s+de\s+conhecimento\s+e\s+assinaturas?|assinaturas?\s+e\s+comprovativo\s+de\s+notificacao|assinaturas?\s+dos?\s+intervenientes?|assinatura\s+do\s+instrutor(?:\(a\))?|assinaturas?|acknowledgement\s+and\s+signatures?|signatures?\s*(?:&|and)\s*acknowledgement|signatures?|accuse\s+de\s+reception\s+et\s+signatures?|recibi\s+y\s+firmas?|firmas?)\s*:?$/i;

const GENERIC_SIGNATORY_LINE_SET = new Set<string>([
  'direcao geral',
  'a direcao geral',
  'pela direcao geral',
  'diretor geral',
  'diretor geral / rh',
  'direcao geral / recursos humanos',
  'a direcao geral / recursos humanos',
  'direcao geral e recursos humanos',
  'a direcao geral e recursos humanos',
  'direcao de recursos humanos',
  'direcao de recursos humanos / direcao geral',
  'diretor de recursos humanos',
  'departamento de recursos humanos',
  'recursos humanos',
  'administracao',
  'a administracao',
  'pela administracao',
  'administracao / direcao',
  'direcao / administracao',
  'direcao / recursos humanos',
  'a direcao / recursos humanos',
  'direcao',
  'a direcao',
  'pela direcao',
  'representante legal',
  'representante legal da empresa',
  'entidade empregadora',
  'a entidade empregadora',
  'pela entidade empregadora',
  'a gerencia',
  'pela gerencia',
  'gerencia',
  'instrutor',
  'instrutora',
  'instrutor(a)',
  'o instrutor',
  'o(a) instrutor(a)',
  'instrutor do processo',
  'instrutor(a) do processo',
  'instrutor(a) do processo disciplinar',
  'o(a) instrutor(a) do processo',
  'assinatura',
  'assinaturas',
  'assinatura e carimbo',
  'carimbo',
  'employer',
  'for the employer',
  'legal representative',
  'management',
  'human resources',
  'pour lemployeur',
  'por la entidad empleadora',
]);

const EXPLICIT_SIGNER_PREFIX_RE =
  /^(?:pela\s+entidade\s+empregadora|a\s+entidade\s+empregadora|validado\s+por\s+rh(?:\s*\/\s*administracao)?|o\(a\)\s+instrutor\(a\)(?:\s+do\s+processo)?|pela\s+administracao|pela\s+direcao|for\s+the\s+employer|pour\s+l'?employeur|por\s+la\s+entidad\s+empleadora)(?:\s*\([^)]*\))?\s*:/i;

const SIGNATURE_UNDERSCORE_LINE_RE = /^_{4,}\s*$/;
const BLANK_DATE_PLACEHOLDER_RE =
  /^(?:data|date|fecha)\s*:?\s*[_.\-\s/]{4,}$/i;

function isKnownIdentityLine(norm: string, knownTokens: Set<string>): boolean {
  if (!norm) return false;
  if (GENERIC_SIGNATORY_LINE_SET.has(norm)) return true;
  if (knownTokens.has(norm)) return true;

  // Match combined forms like "Name (Role)", "Name - Role", "Name — Role", "Name / Role"
  for (const token of knownTokens) {
    if (token.length < 3) continue;
    if (
      norm === token ||
      norm.startsWith(`${token} (`) ||
      norm.startsWith(`${token} - `) ||
      norm.startsWith(`${token} — `) ||
      norm.startsWith(`${token} – `) ||
      norm.startsWith(`${token} / `) ||
      norm.startsWith(`${token}, `)
    ) {
      // Only treat as a trailing signatory line if reasonably short (not a prose sentence)
      if (norm.length <= 130 && !/[.!?]$/.test(norm)) {
        return true;
      }
    }
  }

  return false;
}

export function stripTrailingDuplicateSignatureBlock(
  content: string,
  ctx: SignatureSanitizerContext = {}
): string {
  const raw = (content || '').replace(/\r\n/g, '\n');
  if (!raw.trim()) return content;

  const knownTokens = new Set<string>();
  const candidates = [
    ctx.signerName,
    ctx.signerRole,
    ctx.companyLegalRep,
    ctx.companyLegalRepRole,
    ctx.companyName,
  ];
  for (const c of candidates) {
    const n = normalizeForMatch(c || '');
    if (n && n.length >= 2) {
      knownTokens.add(n);
    }
  }

  let lines = raw.split('\n');

  // 1. Check if the document ends with an explicit Signature Section heading
  //    (e.g. "## ASSINATURAS DOS INTERVENIENTES", "## TOMADA DE CONHECIMENTO E ASSINATURAS").
  //    Only remove it if it is the FINAL major section (no other heading follows it).
  let sigHeadingIdx = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    const isHeadingLike =
      /^#{1,3}\s+/.test(trimmed) ||
      (/^\*\*[^*]+\*\*$/.test(trimmed) && trimmed.length <= 90);

    if (isHeadingLike) {
      const norm = normalizeForMatch(trimmed);
      if (TRAILING_SIGNATURE_SECTION_HEADING_RE.test(norm)) {
        sigHeadingIdx = i;
        break;
      }
      // Reached a real non-signature section heading before finding any signature heading — stop!
      if (/^#{1,2}\s+/.test(trimmed)) {
        break;
      }
    }
  }

  if (sigHeadingIdx >= 0) {
    lines = lines.slice(0, sigHeadingIdx);
  }

  // 2. Peel trailing standalone signatory lines from the bottom upwards
  //    (e.g. "**Direcção Geral**\nDirector Geral", "**Pela Entidade Empregadora:** ...",
  //     underscore lines, blank signature date placeholders).
  let peeled = true;
  let removedCount = 0;
  const maxPeelLines = 12;

  while (peeled && removedCount < maxPeelLines && lines.length > 0) {
    peeled = false;

    // Trim trailing empty lines
    while (lines.length > 0 && !lines[lines.length - 1].trim()) {
      lines.pop();
    }
    if (lines.length === 0) break;

    const lastRaw = lines[lines.length - 1].trim();
    const lastNorm = normalizeForMatch(lastRaw);

    const isDividerAfterRemoved =
      removedCount > 0 && (/^-{3,}$/.test(lastRaw) || /^={3,}$/.test(lastRaw));

    const isSigLine =
      isDividerAfterRemoved ||
      SIGNATURE_UNDERSCORE_LINE_RE.test(lastRaw) ||
      BLANK_DATE_PLACEHOLDER_RE.test(lastNorm) ||
      (EXPLICIT_SIGNER_PREFIX_RE.test(lastNorm) && lastNorm.length <= 140) ||
      TRAILING_SIGNATURE_SECTION_HEADING_RE.test(lastNorm) ||
      isKnownIdentityLine(lastNorm, knownTokens);

    if (isSigLine) {
      lines.pop();
      removedCount++;
      peeled = true;
    }
  }

  // Final trim of trailing blank lines
  while (lines.length > 0 && !lines[lines.length - 1].trim()) {
    lines.pop();
  }

  return lines.join('\n');
}

function normalizeIdentityComparison(raw?: string): string {
  return normalizeForMatch(raw || '')
    .replace(/^(?:a|o|pela|pelo)\s+/, '')
    .trim();
}

export function areIdenticalSignatureLines(name?: string, role?: string): boolean {
  const n1 = normalizeIdentityComparison(name);
  const n2 = normalizeIdentityComparison(role);
  if (!n1 || !n2) return false;
  return n1 === n2;
}

export function resolveDistinctSignerLines(
  name?: string,
  role?: string
): { primaryLine: string; secondaryLine: string } {
  const primaryLine = (name || '').trim();
  const cleanRole = (role || '').trim();
  if (!cleanRole || areIdenticalSignatureLines(primaryLine, cleanRole)) {
    return { primaryLine, secondaryLine: '' };
  }
  return { primaryLine, secondaryLine: cleanRole };
}
