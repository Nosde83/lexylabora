import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { WorkerPortalConfig, WorkerPortalProfile } from '../types';
import { DEFAULT_LEXINA_AVATAR_URL } from '../utils/lexinaConfig';
import {
  runEnhancedWorkerLexinaNative,
  type WorkerLexinaNavAction,
  type WorkerNativeContext,
} from '../utils/lexinaNativeReasoning';
import { notifyLexinaOpenState } from './FloatingActionButton';
import { ConfirmActionModal } from './ConfirmActionModal';

export type WorkerPortalNavTab =
  | 'mural'
  | 'vitrina'
  | 'gamificacao'
  | 'actividades'
  | 'solicitacoes'
  | 'feedback'
  | 'documentos'
  | 'definicoes';

interface WorkerChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  actions?: WorkerLexinaNavAction[];
  sources?: { title: string; uri: string }[];
  createdAt: string;
}

export interface WorkerLexinaChatbotProps {
  profile: WorkerPortalProfile;
  portalConfig: WorkerPortalConfig;
  workerContext: WorkerNativeContext;
  onNavigateTab: (tab: WorkerPortalNavTab) => void;
}

const VALID_TABS = new Set<WorkerPortalNavTab>([
  'mural',
  'vitrina',
  'gamificacao',
  'actividades',
  'solicitacoes',
  'feedback',
  'documentos',
  'definicoes',
]);

function parseWorkerNavTokens(raw: string): { cleanText: string; actions: WorkerLexinaNavAction[] } {
  const actions: WorkerLexinaNavAction[] = [];
  const cleanText = raw
    .replace(/\[\[WNAV:([a-z_]+)\|([^\]]+)\]\]/g, (_m, tab: string, label: string) => {
      if (VALID_TABS.has(tab as WorkerPortalNavTab) && actions.length < 3) {
        actions.push({ tab: tab as WorkerPortalNavTab, label: label.trim() });
      }
      return '';
    })
    .trim();
  return { cleanText, actions };
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-bold">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('*') && tok.endsWith('*')) {
      return (
        <em key={i} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code key={i} className="px-1 py-0.5 rounded bg-slate-200/70 text-[11px] font-mono">
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function renderFormattedMessage(text: string): React.ReactNode {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-xs leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="text-blue-600 font-bold mt-0.5">•</span>
              <span className="flex-1">{renderInlineMarkdown(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

export const WorkerLexinaChatbot: React.FC<WorkerLexinaChatbotProps> = ({
  profile,
  portalConfig,
  workerContext,
  onNavigateTab,
}) => {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    notifyLexinaOpenState(open);
    return () => {
      notifyLexinaOpenState(false);
    };
  }, [open]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [messages, setMessages] = useState<WorkerChatMessage[]>([]);
  const [confirmClearChat, setConfirmClearChat] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const avatarUrl = portalConfig.lexinaAvatarUrl || DEFAULT_LEXINA_AVATAR_URL;
  const firstName = (profile.fullName || '').split(/\s+/)[0] || 'Colaborador(a)';

  const welcomeMessage = useMemo<WorkerChatMessage>(
    () => ({
      id: 'welcome',
      role: 'model',
      text:
        portalConfig.lexinaWelcomeMessage?.trim() ||
        `Olá, **${firstName}**! Sou a **Lexxina**, assistente do Portal do Trabalhador da **${profile.companyName}**. Em que posso ajudar hoje?`,
      createdAt: new Date().toISOString(),
    }),
    [portalConfig.lexinaWelcomeMessage, firstName, profile.companyName]
  );

  const starterPrompts = useMemo(() => {
    const allowed = new Set(portalConfig.lexinaAllowedTopics || []);
    const list: string[] = [];
    if (allowed.has('gamificacao_merito') || allowed.has('portal_ajuda')) {
      list.push('Como funcionam a gamificação e as estrelas de mérito?');
    }
    if (allowed.has('recibos_declaracoes') || allowed.has('portal_ajuda')) {
      list.push('Como peço uma declaração ou recibo ao RH?');
    }
    if (allowed.has('ferias_faltas')) {
      list.push('Qual a diferença entre falta justificada e injustificada?');
    }
    if (allowed.has('direitos_lgt')) {
      list.push('Quantos dias de férias e quanto é o subsídio na LGT 12/23?');
    }
    if (allowed.has('actividades_mural')) {
      list.push('Quais são as próximas actividades da empresa?');
    }
    return list.slice(0, 3);
  }, [portalConfig.lexinaAllowedTopics]);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  if (!portalConfig.lexinaEnabled) {
    return null;
  }

  const allMessages = [welcomeMessage, ...messages];

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || loading) return;

    const userMsg: WorkerChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!overrideText) setInput('');
    setLoading(true);

    try {
      const historyPayload = messages.slice(-10).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      if (portalConfig.lexinaEngineMode === 'app_native') {
        const nativeRes = runEnhancedWorkerLexinaNative({
          message: text,
          workerContext,
          portalConfig,
          history: historyPayload,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `m_${Date.now()}`,
            role: 'model',
            text: nativeRes.text,
            actions: nativeRes.actions,
            createdAt: new Date().toISOString(),
          },
        ]);
        return;
      }

      const resp = await fetch('/api/ai/worker-lexina-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: historyPayload,
          workerContext,
          portalConfig: {
            lexinaEnabled: portalConfig.lexinaEnabled,
            lexinaResponseStyle: portalConfig.lexinaResponseStyle,
            lexinaAllowWebSearch: portalConfig.lexinaAllowWebSearch,
            lexinaAllowWorkerContext: portalConfig.lexinaAllowWorkerContext,
            lexinaCustomInstructions: portalConfig.lexinaCustomInstructions,
            lexinaAllowedTopics: portalConfig.lexinaAllowedTopics,
            lexinaBlockedTopics: portalConfig.lexinaBlockedTopics,
          },
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        reply?: string;
        sources?: { title: string; uri: string }[];
        error?: string;
      };

      if (resp.ok && data.reply) {
        const parsed = parseWorkerNavTokens(data.reply);
        setMessages((prev) => [
          ...prev,
          {
            id: `m_${Date.now()}`,
            role: 'model',
            text: parsed.cleanText,
            actions: parsed.actions,
            sources: Array.isArray(data.sources) ? data.sources : [],
            createdAt: new Date().toISOString(),
          },
        ]);
      } else {
        // Resilient fallback to native cognitive reasoning engine so worker is never left stranded
        const fallback = runEnhancedWorkerLexinaNative({
          message: text,
          workerContext,
          portalConfig,
          history: historyPayload,
        });
        setMessages((prev) => [
          ...prev,
          {
            id: `m_${Date.now()}`,
            role: 'model',
            text: fallback.text,
            actions: fallback.actions,
            createdAt: new Date().toISOString(),
          },
        ]);
      }
    } catch {
      const historyPayload = messages.slice(-10).map((m) => ({
        role: m.role,
        text: m.text,
      }));
      const fallback = runEnhancedWorkerLexinaNative({
        message: text,
        workerContext,
        portalConfig,
        history: historyPayload,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `m_${Date.now()}`,
          role: 'model',
          text: fallback.text,
          actions: fallback.actions,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoice = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) return;

    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    rec.lang = 'pt-PT';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript?.trim();
      if (spoken) setInput((prev) => (prev ? `${prev} ${spoken}` : spoken));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 group flex items-center gap-2.5 pl-2 pr-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-xl border border-white/20 transition-transform hover:scale-[1.03]"
        aria-label="Abrir Assistente Lexxina"
      >
        <img
          src={avatarUrl}
          alt="Lexxina"
          className="w-10 h-10 rounded-full object-cover border-2 border-white/80 bg-white"
        />
        <div className="text-left leading-tight">
          <p className="text-xs font-bold flex items-center gap-1">
            Lexxina <Sparkles className="w-3 h-3" />
          </p>
          <p className="text-[10px] text-white/85">Assistente do Portal</p>
        </div>
      </button>
    );
  }

  return (
    <div
      className={`fixed z-50 bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden transition-all ${
        expanded
          ? 'inset-4 sm:inset-8 rounded-2xl'
          : 'bottom-4 right-4 left-4 sm:left-auto sm:w-[400px] h-[560px] max-h-[82vh] rounded-2xl'
      }`}
    >
      {/* Header styled with Company Palette */}
      <div className="theme-sidebar px-4 py-3 text-white flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={avatarUrl}
            alt="Lexxina"
            className="w-9 h-9 rounded-full object-cover border-2 border-white/60 bg-white shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold truncate flex items-center gap-1.5">
              Lexxina
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/15">
                {portalConfig.lexinaEngineMode === 'gemini' ? 'IA Online' : 'Offline'}
              </span>
            </p>
            <p className="text-[11px] text-white/80 truncate">{profile.companyName}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearChat(true)}
              className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15"
              title="Limpar conversa"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15 hidden sm:inline-flex"
            title={expanded ? 'Reduzir janela' : 'Expandir janela'}
          >
            {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/15"
            title="Fechar Lexxina"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Messages Area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
        {allMessages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 shadow-xs ${
                msg.role === 'user'
                  ? 'bg-blue-600 text-white rounded-br-sm'
                  : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
              }`}
            >
              {renderFormattedMessage(msg.text)}

              {msg.actions && msg.actions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2.5 pt-2 border-t border-slate-100">
                  {msg.actions.map((act, idx) => (
                    <button
                      key={`${act.tab}_${idx}`}
                      type="button"
                      onClick={() => {
                        onNavigateTab(act.tab);
                        if (!expanded) setOpen(false);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold border border-blue-200"
                    >
                      {act.label} <ArrowRight className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              )}

              {msg.sources && msg.sources.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-100 space-y-1">
                  <p className="text-[10px] font-semibold text-slate-400 uppercase">Fontes</p>
                  {msg.sources.slice(0, 3).map((s, idx) => (
                    <a
                      key={idx}
                      href={s.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-[11px] text-blue-600 hover:underline truncate"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{s.title}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {messages.length === 0 && starterPrompts.length > 0 && (
          <div className="pt-1 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-500 px-1">Sugestões rápidas:</p>
            <div className="flex flex-col gap-1.5">
              {starterPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  className="text-left px-3 py-2 rounded-xl bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-xs text-slate-700 font-medium transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {loading && (
          <div className="flex justify-start">
            <div className="px-3.5 py-2.5 rounded-2xl bg-white border border-slate-200 text-xs text-slate-500 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
              A analisar com rigor...
            </div>
          </div>
        )}
      </div>

      {/* Input Area */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
      >
        <button
          type="button"
          onClick={toggleVoice}
          className={`p-2 rounded-xl border transition-colors shrink-0 ${
            listening
              ? 'bg-rose-50 border-rose-300 text-rose-600'
              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
          }`}
          title={listening ? 'Parar ditado por voz' : 'Falar com a Lexxina'}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={2000}
          placeholder="Escreva a sua dúvida..."
          className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 shrink-0"
          aria-label="Enviar mensagem"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      <ConfirmActionModal
        open={confirmClearChat}
        title="Limpar Conversa"
        message="Tem a certeza de que pretende limpar todo o histórico desta conversa com a Lexxina?"
        confirmLabel="Confirmar"
        onCancel={() => setConfirmClearChat(false)}
        onConfirm={() => {
          setMessages([]);
          setConfirmClearChat(false);
        }}
      />
    </div>
  );
};
