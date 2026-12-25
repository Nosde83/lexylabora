import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Globe,
  Loader2,
  Maximize2,
  MessageSquareText,
  Mic,
  Minimize2,
  Send,
  Settings,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  CompanySettings,
  DisciplinaryProcess,
  Employee,
  FinalSettlementRecord,
  NavSection,
  ProcessFollowUp,
  TeamMember,
  WarningRecord,
} from '../types';
import { I18N } from '../utils/i18n';
import { ConfirmActionModal } from './ConfirmActionModal';
import { isAiEngineAllowed, usePlanAccess } from './PlanAccessContext';
import {
  DEFAULT_LEXINA_AVATAR_URL,
  EXTERNAL_AI_PROVIDERS,
  runLexinaNativeResponse,
  type LexinaEngineConfig,
  type LexinaEngineMode,
} from '../utils/lexinaConfig';
import {
  buildLexinaAppContext,
  parseLexinaReply,
  type LexinaAction,
  type LexinaMessage,
  type LexinaSource,
} from '../utils/lexinaContext';
import {
  detectWriteProposalFromUserText,
  executeLexinaWriteProposal,
  extractStructuredWriteFromReply,
  type LexinaWriteContext,
  type LexinaWriteProposal,
} from '../utils/lexinaActionEngine';
import type { ComplianceAlert } from '../utils/notificationEngine';
import { notifyLexinaOpenState } from './FloatingActionButton';

const LEXINA_BUSY_MESSAGE =
  'Encontro-me presentemente a desenvolver diligências processuais inadiáveis, razão pela qual a minha disponibilidade se encontra temporariamente condicionada. Queira consultar-me mais tarde por gentileza!';

const LEGACY_LEXINA_FAB_POS_KEY = 'lexlabora_lexina_fab_pos_v1';
const FAB_DEFAULT_WIDTH = 118;
const FAB_DEFAULT_HEIGHT = 46;
const FAB_EDGE_MARGIN = 8;

interface FabPosition {
  x: number;
  y: number;
}

function clampFabPosition(pos: FabPosition, width = FAB_DEFAULT_WIDTH, height = FAB_DEFAULT_HEIGHT): FabPosition {
  if (typeof window === 'undefined') return pos;
  const maxX = Math.max(FAB_EDGE_MARGIN, window.innerWidth - width - FAB_EDGE_MARGIN);
  const maxY = Math.max(FAB_EDGE_MARGIN, window.innerHeight - height - FAB_EDGE_MARGIN);
  return {
    x: Math.min(Math.max(FAB_EDGE_MARGIN, pos.x), maxX),
    y: Math.min(Math.max(FAB_EDGE_MARGIN, pos.y), maxY),
  };
}

interface LexinaChatbotProps {
  workspaceOwnerId: string;
  userName: string;
  userEmail: string;
  isAdmin: boolean;
  activeSection: NavSection;
  language: AppLanguage;
  config: LexinaEngineConfig;
  avatarUrl?: string;
  company: CompanySettings;
  teamMembers: TeamMember[];
  employees: Employee[];
  warnings: WarningRecord[];
  processes: DisciplinaryProcess[];
  followUps: ProcessFollowUp[];
  settlements?: FinalSettlementRecord[];
  alerts: ComplianceAlert[];
  maxEmployeesLimit?: number | null;
  onNavigateSection: (section: NavSection) => void;
  onOpenProcess: (processId: string) => void;
  onOpenWarning?: (warningId: string) => void;
  onOpenLexinaSettings?: () => void;
  onIncrementWarningCounter?: () => Promise<void>;
  onIncrementPdCounter?: () => Promise<void>;
  onNotifyToast?: (toast: {
    title: string;
    body: string;
    tone?: 'info' | 'warning' | 'critical' | 'success';
  }) => void;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={keyIdx++} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={keyIdx++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={keyIdx++}
          className="px-1 py-0.5 rounded bg-slate-100 text-[11px] font-mono text-slate-800"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

function FormattedLexinaText({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyBase: number) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyBase}`} className="list-disc pl-4 space-y-1 my-1.5">
        {listItems.map((item, i) => (
          <li key={i} className="leading-relaxed">
            {renderInlineMarkdown(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }

    const bulletMatch = line.match(/^[-•*]\s+(.+)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]);
      return;
    }

    flushList(idx);

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        <p key={`h-${idx}`} className="font-semibold text-slate-900 mt-2 mb-1">
          {renderInlineMarkdown(headingMatch[1])}
        </p>
      );
      return;
    }

    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed my-1">
        {renderInlineMarkdown(line)}
      </p>
    );
  });

  flushList(lines.length);

  return <div className="text-[13px] text-slate-700 break-words">{blocks}</div>;
}

const LexinaChatbotInner: React.FC<LexinaChatbotProps> = ({
  workspaceOwnerId,
  userName,
  userEmail,
  isAdmin,
  activeSection,
  language,
  config,
  avatarUrl,
  company,
  teamMembers,
  employees,
  warnings,
  processes,
  followUps,
  settlements = [],
  alerts,
  maxEmployeesLimit,
  onNavigateSection,
  onOpenProcess,
  onOpenWarning,
  onOpenLexinaSettings,
  onIncrementWarningCounter,
  onIncrementPdCounter,
  onNotifyToast,
}) => {
  const ld = I18N[language].lexina;
  const ls = I18N[language].lexinaSettings;
  const storageKey = `lexlabora_lexina_chat_${workspaceOwnerId}`;
  const { allowedAiEngines } = usePlanAccess();

  const [chatgptConnected, setChatgptConnected] = useState(false);

  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/chatgpt/status', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { connected?: boolean } | null) => {
        if (active && data) setChatgptConnected(Boolean(data.connected));
      })
      .catch(() => {
        if (active) setChatgptConnected(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const effectiveMode = useMemo<LexinaEngineMode | null>(() => {
    if (config.mode === 'app_native' && isAiEngineAllowed('offline', allowedAiEngines)) {
      return 'app_native';
    }
    if (
      config.mode === 'gemini' &&
      chatgptConnected &&
      isAiEngineAllowed('gemini', allowedAiEngines)
    ) {
      return 'gemini';
    }
    if (
      config.mode === 'external' &&
      chatgptConnected &&
      isAiEngineAllowed('other_external', allowedAiEngines)
    ) {
      return 'external';
    }
    if (isAiEngineAllowed('offline', allowedAiEngines)) return 'app_native';
    if (chatgptConnected && isAiEngineAllowed('gemini', allowedAiEngines)) return 'gemini';
    if (chatgptConnected && isAiEngineAllowed('other_external', allowedAiEngines)) return 'external';
    return null;
  }, [config.mode, allowedAiEngines, chatgptConnected]);

  const activeEngineLabel = useMemo(() => {
    if (!effectiveMode) return 'Sem motor de IA no plano';
    if (effectiveMode === 'app_native') return ls.engineShortNative;
    if (effectiveMode === 'gemini') {
      return config.geminiTier === 'paid' ? ls.engineShortGeminiPaid : ls.engineShortGeminiFree;
    }
    const prov =
      EXTERNAL_AI_PROVIDERS.find((p) => p.id === config.externalProvider) ||
      EXTERNAL_AI_PROVIDERS[0];
    return prov.name;
  }, [effectiveMode, config.geminiTier, config.externalProvider, ls]);

  useEffect(() => {
    notifyLexinaOpenState(open);
    return () => {
      notifyLexinaOpenState(false);
    };
  }, [open]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClearChat, setConfirmClearChat] = useState(false);

  // Draggable launcher position: null = anchored cleanly to bottom-right corner until user drags it
  const [fabPos, setFabPos] = useState<FabPosition | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fabButtonRef = useRef<HTMLButtonElement>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPosX: number;
    startPosY: number;
    moved: boolean;
  } | null>(null);

  // Clean up legacy saved coordinates so launcher always starts cleanly at bottom-right
  useEffect(() => {
    try {
      window.localStorage.removeItem(LEGACY_LEXINA_FAB_POS_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Keep dragged launcher clamped inside viewport when window resizes
  useEffect(() => {
    const onResize = () => {
      const rect = fabButtonRef.current?.getBoundingClientRect();
      setFabPos((prev) =>
        prev
          ? clampFabPosition(
              prev,
              rect?.width || FAB_DEFAULT_WIDTH,
              rect?.height || FAB_DEFAULT_HEIGHT
            )
          : null
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleFabPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPosX: fabPos ? fabPos.x : rect.left,
      startPosY: fabPos ? fabPos.y : rect.top,
      moved: false,
    };
  };

  const handleFabPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) > 5) {
      drag.moved = true;
      setIsDragging(true);
    }
    if (drag.moved) {
      const rect = fabButtonRef.current?.getBoundingClientRect();
      const next = clampFabPosition(
        { x: drag.startPosX + dx, y: drag.startPosY + dy },
        rect?.width || FAB_DEFAULT_WIDTH,
        rect?.height || FAB_DEFAULT_HEIGHT
      );
      setFabPos(next);
    }
  };

  const handleFabPointerUpOrCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    dragStateRef.current = null;
    setIsDragging(false);

    if (drag.moved) {
      const rect = fabButtonRef.current?.getBoundingClientRect();
      const finalPos = clampFabPosition(
        {
          x: drag.startPosX + (e.clientX - drag.startClientX),
          y: drag.startPosY + (e.clientY - drag.startClientY),
        },
        rect?.width || FAB_DEFAULT_WIDTH,
        rect?.height || FAB_DEFAULT_HEIGHT
      );
      setFabPos(finalPos);
    } else if (e.type === 'pointerup') {
      setOpen((prev) => !prev);
    }
  };

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [messages, setMessages] = useState<LexinaMessage[]>(() => {
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed as LexinaMessage[];
      }
    } catch {
      // ignore session storage errors
    }
    return [];
  });

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setMessages(parsed as LexinaMessage[]);
          return;
        }
      }
    } catch {
      // ignore
    }
    setMessages([]);
  }, [storageKey]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-30)));
    } catch {
      // ignore
    }
  }, [messages, storageKey]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages, sending]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const firstName = useMemo(() => {
    const clean = (userName || '').trim();
    if (!clean || clean.includes('@')) return '';
    return clean.split(/\s+/)[0];
  }, [userName]);

  // Keep latest workspace props in a ref and build the context snapshot lazily ONLY when sending a message
  // (avoids expensive serialization/re-computation on every Firestore update while Lexina is closed or idle)
  const latestContextPropsRef = useRef({
    userName,
    userEmail,
    isAdmin,
    activeSection,
    language,
    company,
    teamMembers,
    employees,
    warnings,
    processes,
    followUps,
    settlements,
    alerts,
  });
  latestContextPropsRef.current = {
    userName,
    userEmail,
    isAdmin,
    activeSection,
    language,
    company,
    teamMembers,
    employees,
    warnings,
    processes,
    followUps,
    settlements,
    alerts,
  };

  const sendMessage = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || sending) return;

    const userMsg: LexinaMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const historyForApi = messages
      .filter((m) => !m.isError)
      .slice(-12)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    if (rawText === undefined) setInput('');
    setSending(true);

    try {
      const effectiveContext = config.allowAppDataAccess
        ? buildLexinaAppContext(latestContextPropsRef.current)
        : null;

      const writeCtx: LexinaWriteContext = {
        workspaceOwnerId,
        userName,
        userEmail,
        language,
        company,
        teamMembers,
        employees,
        processes,
        maxEmployeesLimit,
        onIncrementWarningCounter,
        onIncrementPdCounter,
      };

      // Check local natural-language data-entry intent immediately
      const localWriteMatch = config.allowAppDataAccess
        ? detectWriteProposalFromUserText(text, writeCtx)
        : null;

      if (!effectiveMode) {
        setMessages((prev) => [
          ...prev,
          {
            id: `m-${Date.now()}`,
            role: 'model',
            text: 'O seu plano de subscrição actual não inclui motores de IA activos para o Chatbot Lexxina. Actualize o seu plano para continuar.',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
        return;
      }

      if (effectiveMode === 'app_native') {
        if (localWriteMatch) {
          setMessages((prev) => [
            ...prev,
            {
              id: `m-${Date.now()}`,
              role: 'model',
              text: localWriteMatch.replyText,
              writeProposal: localWriteMatch.proposal,
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
          ]);
          return;
        }

        let webSnippets: { title: string; snippet: string; uri: string }[] = [];
        const wantsLawLookup =
          config.allowWebSearch &&
          /(lei|lgt|12\/23|decreto|di[aá]rio|angola|trabalho|despedimento|f[eé]rias|sal[aá]rio|labour|law|droit)/i.test(
            text
          );

        if (wantsLawLookup) {
          try {
            const controller = new AbortController();
            const timer = window.setTimeout(() => controller.abort(), 3500);
            try {
              const lookupResp = await fetch('/api/ai/lexina-web-lookup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ query: text, language }),
                signal: controller.signal,
              });
              if (lookupResp.ok) {
                const lookupData = await lookupResp.json().catch(() => ({}));
                if (Array.isArray(lookupData.results)) {
                  webSnippets = lookupData.results;
                }
              }
            } finally {
              window.clearTimeout(timer);
            }
          } catch {
            // Optional public lookup failure does not block native response
          }
        }

        const nativeResult = runLexinaNativeResponse({
          message: text,
          language,
          appContext: effectiveContext,
          history: historyForApi,
          webSnippets,
        });

        setMessages((prev) => [
          ...prev,
          {
            id: `m-${Date.now()}`,
            role: 'model',
            text: nativeResult.text,
            sources: nativeResult.sources,
            actions: nativeResult.actions,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
        return;
      }

      const payload = JSON.stringify({
        message: text,
        language,
        history: historyForApi,
        appContext: effectiveContext,
        engineConfig: {
          mode: effectiveMode,
          geminiTier: config.geminiTier,
          externalProvider: config.externalProvider,
          externalModel: config.externalModel,
          externalBaseUrl: config.externalBaseUrl,
          allowWebSearch: config.allowWebSearch,
          responseStyle: config.responseStyle,
        },
      });

      let replyText = '';
      let sources: LexinaSource[] = [];

      for (let attempt = 1; attempt <= 2; attempt++) {
        const controller = new AbortController();
        const startedAt = Date.now();
        const timer = window.setTimeout(() => controller.abort(), 90_000);
        try {
          const resp = await fetch('/api/ai/lexina-chat', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
            signal: controller.signal,
          });
          const data = await resp.json().catch(() => ({}));
          if (resp.ok && typeof data?.reply === 'string' && data.reply.trim()) {
            replyText = data.reply;
            sources = Array.isArray(data.sources) ? data.sources : [];
            break;
          }
        } catch {
          // Will retry once only if the failure was quick (transient network blip)
        } finally {
          window.clearTimeout(timer);
        }

        if (Date.now() - startedAt > 20_000) {
          break;
        }
        if (attempt < 2) {
          await new Promise((r) => window.setTimeout(r, 650));
        }
      }

      if (!replyText.trim()) {
        // Graceful fallback: if online AI was unavailable but user gave an explicit data-entry command, execute proposal locally!
        if (localWriteMatch) {
          setMessages((prev) => [
            ...prev,
            {
              id: `m-${Date.now()}`,
              role: 'model',
              text: localWriteMatch.replyText,
              writeProposal: localWriteMatch.proposal,
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
          ]);
          return;
        }
        throw new Error(LEXINA_BUSY_MESSAGE);
      }

      const { cleanReply: replyWithoutWriteTag, proposal: aiWriteProposal } =
        config.allowAppDataAccess
          ? extractStructuredWriteFromReply(replyText, writeCtx)
          : { cleanReply: replyText, proposal: null };

      const { cleanText, actions } = parseLexinaReply(replyWithoutWriteTag);
      const resolvedProposal = aiWriteProposal || localWriteMatch?.proposal;

      if (!cleanText.trim() && !resolvedProposal) {
        throw new Error(LEXINA_BUSY_MESSAGE);
      }

      const modelMsg: LexinaMessage = {
        id: `m-${Date.now()}`,
        role: 'model',
        text: cleanText || localWriteMatch?.replyText || '',
        sources,
        actions,
        writeProposal: resolvedProposal,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, modelMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'model',
          text: LEXINA_BUSY_MESSAGE,
          isError: true,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleActionClick = (action: LexinaAction) => {
    if (action.type === 'pd') {
      onOpenProcess(action.target);
    } else {
      onNavigateSection(action.target as NavSection);
    }
    if (window.innerWidth < 1024) {
      setOpen(false);
    }
  };

  const updateProposalInMessage = (
    msgId: string,
    updater: (prop: LexinaWriteProposal) => LexinaWriteProposal
  ) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.writeProposal
          ? { ...m, writeProposal: updater(m.writeProposal) }
          : m
      )
    );
  };

  const handleConfirmWriteProposal = async (msgId: string, proposal: LexinaWriteProposal) => {
    if (proposal.status !== 'pending' || proposal.blockingError) return;
    updateProposalInMessage(msgId, (p) => ({ ...p, status: 'executing', resultMessage: undefined }));

    try {
      const writeCtx: LexinaWriteContext = {
        workspaceOwnerId,
        userName,
        userEmail,
        language,
        company,
        teamMembers,
        employees,
        processes,
        maxEmployeesLimit,
        onIncrementWarningCounter,
        onIncrementPdCounter,
      };
      const res = await executeLexinaWriteProposal(proposal, writeCtx);
      updateProposalInMessage(msgId, (p) => ({
        ...p,
        status: 'done',
        createdDocId: res.docId,
        createdCode: res.code,
        resultMessage: res.message,
      }));
      onNotifyToast?.({
        title: `Lexina — ${proposal.menuLabel}`,
        body: res.message,
        tone: 'success',
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Erro ao gravar os dados na plataforma.';
      updateProposalInMessage(msgId, (p) => ({
        ...p,
        status: 'error',
        resultMessage: errMsg,
      }));
    }
  };

  const handleCancelWriteProposal = (msgId: string) => {
    updateProposalInMessage(msgId, (p) => ({
      ...p,
      status: 'cancelled',
      resultMessage: 'Entrada de dados cancelada pelo utilizador.',
    }));
  };

  const handleOpenCreatedRecord = (proposal: LexinaWriteProposal) => {
    if (proposal.kind === 'create_process' && proposal.createdDocId) {
      onOpenProcess(proposal.createdDocId);
    } else if (proposal.kind === 'create_warning' && proposal.createdDocId && onOpenWarning) {
      onOpenWarning(proposal.createdDocId);
    } else {
      onNavigateSection(proposal.targetSection);
    }
    if (window.innerWidth < 1024) {
      setOpen(false);
    }
  };

  const handleCopy = async (msg: LexinaMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId((curr) => (curr === msg.id ? null : curr)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleClearChat = () => {
    setMessages([]);
    try {
      window.sessionStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  };

  const toggleVoiceRecording = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 100) return;

        setTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const res = String(reader.result || '');
              resolve(res.includes(',') ? res.split(',')[1] : res);
            };
            reader.onerror = () => reject(new Error('Audio read error'));
            reader.readAsDataURL(blob);
          });

          const resp = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: blob.type || 'audio/webm',
              language,
              context: 'Pergunta falada para a assistente Lexxina',
            }),
          });
          const data = await resp.json().catch(() => ({}));
          if (resp.ok && data.transcript) {
            setInput((prev) => (prev ? `${prev} ${data.transcript}` : data.transcript));
            textareaRef.current?.focus();
          }
        } catch {
          // Silently recover if audio transcription fails or times out
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setRecording(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const panelStyle = useMemo<React.CSSProperties>(() => {
    if (typeof window === 'undefined') return { right: 16, bottom: 72 };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const targetW = Math.min(expanded ? 560 : 410, vw - 24);
    const targetH = Math.min(expanded ? 720 : 580, vh - 92);

    if (!fabPos) {
      return {
        right: '16px',
        bottom: '74px',
        width: `${Math.round(targetW)}px`,
        height: `${Math.round(targetH)}px`,
      };
    }

    const fabW = fabButtonRef.current?.offsetWidth || FAB_DEFAULT_WIDTH;
    const fabH = fabButtonRef.current?.offsetHeight || FAB_DEFAULT_HEIGHT;

    const preferredLeft =
      fabPos.x + fabW / 2 > vw / 2 ? fabPos.x + fabW - targetW : fabPos.x;
    const left = Math.min(Math.max(12, preferredLeft), Math.max(12, vw - targetW - 12));

    const spaceAbove = fabPos.y - 12;
    const spaceBelow = vh - (fabPos.y + fabH) - 12;
    let top: number;
    if (spaceAbove >= targetH || spaceAbove >= spaceBelow) {
      top = Math.max(12, fabPos.y - targetH - 10);
    } else {
      top = Math.min(vh - targetH - 12, fabPos.y + fabH + 10);
    }
    return {
      left: `${Math.round(left)}px`,
      top: `${Math.round(Math.max(12, top))}px`,
      width: `${Math.round(targetW)}px`,
      height: `${Math.round(targetH)}px`,
    };
  }, [expanded, fabPos]);

  return (
    <div className="no-print">
      {/* Chat Panel */}
      {open && (
        <div
          style={panelStyle}
          className="fixed z-50 bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label="Lexxina"
        >
          {/* Header */}
          <div className="theme-sidebar px-4 py-3.5 text-white flex items-center justify-between gap-3 shrink-0 border-b border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-white text-blue-900 font-display font-bold text-sm flex items-center justify-center shrink-0 shadow-sm ring-1 ring-white/30 overflow-hidden">
                <img
                  src={avatarUrl || DEFAULT_LEXINA_AVATAR_URL}
                  alt="Lexxina"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-white leading-none">Lexxina</h2>
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-200 truncate">
                    {config.allowWebSearch && <Globe className="w-3 h-3 shrink-0" />}
                    <span className="truncate">{activeEngineLabel}</span>
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 truncate mt-1">{ld.subtitle}</p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {onOpenLexinaSettings && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenLexinaSettings();
                    if (window.innerWidth < 1024) setOpen(false);
                  }}
                  title={ls.openLexinaSettings}
                  aria-label={ls.openLexinaSettings}
                  className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                >
                  <Settings className="w-4 h-4" />
                </button>
              )}
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmClearChat(true)}
                  title={ld.clearChat}
                  aria-label={ld.clearChat}
                  className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                title={expanded ? ld.collapse : ld.expand}
                aria-label={expanded ? ld.collapse : ld.expand}
                className="hidden sm:inline-flex p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
              >
                {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title={ld.close}
                aria-label={ld.close}
                className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages Body */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-slate-50">
            {messages.length === 0 ? (
              <div className="space-y-4 pt-2">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {firstName
                      ? ld.greetingNamed.replace('{name}', firstName)
                      : ld.greetingGeneric}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">{ld.introBody}</p>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider px-0.5">
                    {ld.suggestionsLabel}
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {[
                      ld.prompt1,
                      ld.prompt2,
                      'Regista o trabalhador Carlos Mendes, departamento Logística, função Motorista, salário 220.000 Kz',
                      'Emite uma advertência moderada por faltas injustificadas para o primeiro trabalhador da lista',
                    ].map((prompt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => void sendMessage(prompt)}
                        className="text-left px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50 rounded-xl transition-colors leading-snug"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                const wp = msg.writeProposal;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 ${
                        isUser
                          ? 'bg-blue-900 text-white rounded-br-sm'
                          : msg.isError
                            ? 'bg-amber-50/90 border border-amber-200/80 text-amber-950 rounded-bl-sm'
                            : 'bg-white border border-slate-200 rounded-bl-sm shadow-xs'
                      }`}
                    >
                      {isUser ? (
                        <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                          {msg.text}
                        </p>
                      ) : msg.isError ? (
                        <p className="text-xs leading-relaxed">{msg.text}</p>
                      ) : (
                        <FormattedLexinaText text={msg.text} />
                      )}

                      {/* Interactive Data-Entry Proposal Card */}
                      {!isUser && wp && (
                        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/90 overflow-hidden">
                          <div className="px-3 py-2 bg-slate-900 text-white flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold truncate">
                              <Database className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span className="truncate">{wp.title}</span>
                            </span>
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/15 text-slate-100 shrink-0">
                              {wp.menuLabel}
                            </span>
                          </div>

                          <div className="p-3 space-y-2">
                            <dl className="grid grid-cols-1 gap-1.5 text-[11px]">
                              {wp.summaryFields.map((f, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-start justify-between gap-2 border-b border-slate-200/70 pb-1 last:border-b-0 last:pb-0"
                                >
                                  <dt className="text-slate-500 font-medium shrink-0">{f.label}:</dt>
                                  <dd className="text-slate-900 font-semibold text-right break-words">
                                    {f.value}
                                  </dd>
                                </div>
                              ))}
                            </dl>

                            {wp.warningNote && !wp.blockingError && wp.status === 'pending' && (
                              <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{wp.warningNote}</span>
                              </div>
                            )}

                            {wp.blockingError && (
                              <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-800 flex items-start gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{wp.blockingError}</span>
                              </div>
                            )}

                            {wp.status === 'done' && (
                              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2">
                                <p className="text-[11px] font-semibold text-emerald-900 flex items-center gap-1.5">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  <span>{wp.resultMessage || 'Registo gravado com sucesso!'}</span>
                                </p>
                                <button
                                  type="button"
                                  onClick={() => handleOpenCreatedRecord(wp)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                                >
                                  <span>Abrir em {wp.menuLabel}</span>
                                  <ArrowUpRight className="w-3 h-3" />
                                </button>
                              </div>
                            )}

                            {wp.status === 'cancelled' && (
                              <p className="text-[11px] text-slate-500 italic">
                                {wp.resultMessage || 'Cancelado.'}
                              </p>
                            )}

                            {wp.status === 'error' && (
                              <div className="space-y-2">
                                <p className="text-[11px] text-red-700 font-medium">
                                  {wp.resultMessage}
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateProposalInMessage(msg.id, (p) => ({
                                      ...p,
                                      status: 'pending',
                                      resultMessage: undefined,
                                    }))
                                  }
                                  className="text-[11px] font-semibold text-blue-900 hover:underline"
                                >
                                  Tentar novamente
                                </button>
                              </div>
                            )}

                            {(wp.status === 'pending' || wp.status === 'executing') &&
                              !wp.blockingError && (
                                <div className="pt-1 flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={wp.status === 'executing'}
                                    onClick={() => void handleConfirmWriteProposal(msg.id, wp)}
                                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-70 transition-colors"
                                  >
                                    {wp.status === 'executing' ? (
                                      <>
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        <span>A registar...</span>
                                      </>
                                    ) : (
                                      <>
                                        <Check className="w-3.5 h-3.5" />
                                        <span>Confirmar e Registar</span>
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={wp.status === 'executing'}
                                    onClick={() => handleCancelWriteProposal(msg.id)}
                                    className="px-3 py-1.5 text-[11px] font-semibold text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg disabled:opacity-50 transition-colors"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              )}
                          </div>
                        </div>
                      )}

                      {/* Clickable App Navigation / Process Actions */}
                      {!isUser && msg.actions && msg.actions.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                          {msg.actions.map((act, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleActionClick(act)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors"
                            >
                              <span>{act.label}</span>
                              <ArrowUpRight className="w-3 h-3 shrink-0" />
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Grounded Live Web Sources */}
                      {!isUser && msg.sources && msg.sources.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-slate-100 space-y-1">
                          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                            <Globe className="w-3 h-3" />
                            {ld.sourcesLabel}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {msg.sources.map((src, idx) => (
                              <a
                                key={idx}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 text-[11px] text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors truncate"
                                title={src.title}
                              >
                                <span className="truncate max-w-[180px]">{src.title}</span>
                                <ArrowUpRight className="w-3 h-3 shrink-0 text-slate-400" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-1 px-1 flex items-center gap-2 text-[10px] text-slate-400">
                      <span className="tabular-nums">{msg.timestamp}</span>
                      {!isUser && !msg.isError && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg)}
                          className="inline-flex items-center gap-0.5 hover:text-slate-600 transition-colors"
                          title={ld.copyReply}
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {sending && (
              <div className="flex items-start">
                <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-3.5 py-2.5 flex items-center gap-2 text-xs text-slate-500 shadow-xs">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700 shrink-0" />
                  <span>{ld.thinking}</span>
                </div>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Composer */}
          <div className="p-3 bg-white border-t border-slate-200 shrink-0">
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => void toggleVoiceRecording()}
                disabled={sending || transcribing}
                title={recording ? ld.stopVoice : ld.startVoice}
                aria-label={recording ? ld.stopVoice : ld.startVoice}
                className={`p-2.5 rounded-xl border transition-colors shrink-0 ${
                  recording
                    ? 'bg-red-50 border-red-300 text-red-700'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {transcribing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : recording ? (
                  <Square className="w-4 h-4 fill-current" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={sending}
                placeholder={recording ? ld.listeningPlaceholder : ld.inputPlaceholder}
                className="flex-1 resize-none max-h-28 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 leading-relaxed"
              />

              <button
                type="button"
                disabled={!input.trim() || sending}
                onClick={() => void sendMessage()}
                aria-label={ld.send}
                className="p-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white disabled:opacity-45 transition-colors shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Draggable Floating Launcher Button (anchored bottom-right by default, freely draggable anywhere) */}
      <button
        ref={fabButtonRef}
        type="button"
        style={
          fabPos
            ? {
                left: `${Math.round(fabPos.x)}px`,
                top: `${Math.round(fabPos.y)}px`,
              }
            : undefined
        }
        onPointerDown={handleFabPointerDown}
        onPointerMove={handleFabPointerMove}
        onPointerUp={handleFabPointerUpOrCancel}
        onPointerCancel={handleFabPointerUpOrCancel}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((prev) => !prev);
          }
        }}
        title="Arrastar para qualquer parte do ecrã ou clicar para abrir a Lexxina"
        className={`fixed z-50 touch-none select-none inline-flex items-center gap-2.5 rounded-full bg-blue-900 hover:bg-blue-800 text-white shadow-lg border border-white/15 ${
          fabPos ? '' : 'bottom-4 right-4'
        } ${
          isDragging ? 'cursor-grabbing scale-105 shadow-2xl' : 'cursor-grab'
        } ${!open ? 'pl-1.5 pr-4 py-1.5' : 'px-4 py-2.5'}`}
        aria-label={open ? ld.close : ld.launcherLabel}
        aria-expanded={open}
      >
        {open ? (
          <X className="w-4 h-4 shrink-0" />
        ) : (
          <span className="w-8 h-8 rounded-full overflow-hidden ring-2 ring-white/35 bg-white shrink-0 block pointer-events-none">
            <img
              src={avatarUrl || DEFAULT_LEXINA_AVATAR_URL}
              alt="Lexxina"
              draggable={false}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </span>
        )}
        <span className="text-xs font-semibold tracking-tight whitespace-nowrap pointer-events-none">
          Lexxina
        </span>
      </button>

      <ConfirmActionModal
        open={confirmClearChat}
        title="Limpar Conversa"
        message="Tem a certeza de que pretende apagar todo o histórico da conversa actual com a Lexxina?"
        confirmLabel="Confirmar"
        onCancel={() => setConfirmClearChat(false)}
        onConfirm={() => {
          handleClearChat();
          setConfirmClearChat(false);
        }}
      />
    </div>
  );
};

export const LexinaChatbot = React.memo(LexinaChatbotInner);
