import React, { useEffect, useRef, useState } from 'react';
import { FileText, Loader2, Mic, Square, Upload } from 'lucide-react';
import type { AppLanguage } from '../types';
import { parseEvidenceFileLocally } from '../ai/documentAndAudioParser';
import { transcribeAudioApi } from '../utils/api';
import { readAutomationConfig } from '../utils/automationConfig';
import { I18N } from '../utils/i18n';
import { polishNaturalLegalProse } from '../utils/offlineCognitiveSynthesizer';

interface AudioRecorderButtonProps {
  context?: string;
  language?: AppLanguage;
  onTranscribed: (text: string) => void;
  disabled?: boolean;
}

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results?: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function getSpeechLang(language: AppLanguage): string {
  if (language === 'en') return 'en-GB';
  if (language === 'fr') return 'fr-FR';
  if (language === 'es') return 'es-ES';
  if (language === 'pt') return 'pt-PT';
  return 'pt-AO';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler ficheiro de áudio.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.readAsDataURL(blob);
  });
}

export function AudioRecorderButton({
  context,
  language = 'pt-ao',
  onTranscribed,
  disabled,
}: AudioRecorderButtonProps) {
  const dict = I18N[language];
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [livePreview, setLivePreview] = useState('');
  const [statusHint, setStatusHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const speechFinalTextRef = useRef<string>('');
  const speechInterimTextRef = useRef<string>('');
  const chunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      setSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    return () => {
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  const readFileLabel =
    language === 'en'
      ? 'Read File'
      : language === 'fr'
        ? 'Lire Fichier'
        : language === 'es'
          ? 'Leer Archivo'
          : 'Ler Ficheiro';

  const readingFileLabel =
    language === 'en'
      ? 'Reading file...'
      : language === 'fr'
        ? 'Lecture du fichier...'
        : language === 'es'
          ? 'Leyendo archivo...'
          : 'A ler ficheiro...';

  const processAudioBlob = async (
    blob: Blob,
    mimeType: string,
    localCapturedTranscript?: string
  ) => {
    setTranscribing(true);
    setError(null);
    setStatusHint(null);

    const cfg = readAutomationConfig();
    const localRaw = (localCapturedTranscript || '').trim();
    const isOfflineEngine = cfg.documentEngine === 'offline';
    const isBrowserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    try {
      // 1. When Sistema Offline is selected (or browser is offline) and local voice capture succeeded,
      // interpret and polish locally with ZERO API call!
      if ((isOfflineEngine || isBrowserOffline) && localRaw.length >= 2) {
        const polished = polishNaturalLegalProse(localRaw, language);
        onTranscribed(polished || localRaw);
        setStatusHint(
          language === 'en'
            ? 'Voice heard & interpreted locally (Offline System).'
            : language === 'fr'
              ? 'Voix écoutée et interprétée localement (Système Hors Ligne).'
              : language === 'es'
                ? 'Voz escuchada e interpretada localmente (Sistema Offline).'
                : 'Áudio ouvido, interpretado e redigido localmente (Sistema Offline).'
        );
        return;
      }

      // 2. Try server transcription (when online and either Gemini API mode or uploaded audio file without local transcript)
      if (!isBrowserOffline) {
        try {
          const base64 = await blobToBase64(blob);
          const transcript = await transcribeAudioApi({
            audioBase64: base64,
            mimeType: mimeType || 'audio/webm',
            context,
            language,
          });
          const polished = polishNaturalLegalProse(transcript, language);
          onTranscribed(polished || transcript);
          return;
        } catch (serverErr) {
          // Graceful fallback to local captured transcript if server transcription fails (quota/offline)
          if (localRaw.length >= 2) {
            const polished = polishNaturalLegalProse(localRaw, language);
            onTranscribed(polished || localRaw);
            setStatusHint(
              language === 'en'
                ? 'Completed locally via Offline System voice interpreter.'
                : language === 'fr'
                  ? 'Interprété localement par le Système Hors Ligne.'
                  : language === 'es'
                    ? 'Interpretado localmente por el Sistema Offline.'
                    : 'Concluído localmente pelo interpretador de voz do Sistema Offline.'
            );
            return;
          }
          throw serverErr;
        }
      }

      // 3. Fully offline uploaded audio file without live mic transcript
      if (localRaw.length >= 2) {
        const polished = polishNaturalLegalProse(localRaw, language);
        onTranscribed(polished || localRaw);
      } else {
        setError(
          language === 'en'
            ? 'You are offline. Use "Record Audio" for local voice interpretation or upload a text/PDF/DOCX file via "Read File".'
            : language === 'fr'
              ? 'Vous êtes hors ligne. Utilisez « Enregistrer Audio » pour la dictée locale ou « Lire Fichier » pour importer un PDF/DOCX/TXT.'
              : language === 'es'
                ? 'Sin conexión. Utilice «Grabar Audio» para dictado local o «Leer Archivo» para importar PDF/DOCX/TXT.'
                : 'Sem ligação à internet. Utilize «Gravar Áudio» para escuta e interpretação local em directo, ou «Ler Ficheiro» (PDF/DOCX/XLSX/TXT).'
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao interpretar áudio.');
    } finally {
      setTranscribing(false);
    }
  };

  const startRecording = async () => {
    setError(null);
    setStatusHint(null);
    setLivePreview('');
    speechFinalTextRef.current = '';
    speechInterimTextRef.current = '';

    const cfg = readAutomationConfig();
    const SpeechCtor = cfg.enableOfflineAudioAndDocParsing ? getSpeechRecognitionCtor() : null;

    // Launch local browser speech recognition simultaneously so Offline System hears & interprets locally
    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.lang = getSpeechLang(language);
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (event: SpeechRecognitionEventLike) => {
          const results = event.results;
          if (!results) return;
          let interim = '';
          let finalAppend = '';
          const startIdx = event.resultIndex ?? 0;
          for (let i = startIdx; i < results.length; i++) {
            const item = results[i];
            const piece = String(item?.[0]?.transcript || '').trim();
            if (!piece) continue;
            if (item?.isFinal) {
              finalAppend += (finalAppend ? ' ' : '') + piece;
            } else {
              interim += (interim ? ' ' : '') + piece;
            }
          }
          if (finalAppend) {
            speechFinalTextRef.current = [speechFinalTextRef.current, finalAppend]
              .filter(Boolean)
              .join(' ')
              .trim();
          }
          speechInterimTextRef.current = interim;
          setLivePreview(
            [speechFinalTextRef.current, interim].filter(Boolean).join(' ').trim()
          );
        };
        rec.onerror = () => {
          // Non-fatal: MediaRecorder still captures audio as fallback
        };
        rec.onend = () => {
          // SpeechRecognition stops when user finishes speaking or clicks Stop
        };
        speechRecRef.current = rec;
        rec.start();
      } catch {
        speechRecRef.current = null;
      }
    }

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (speechRecRef.current) {
          setSeconds(0);
          setRecording(true);
          return;
        }
        setError('Microfone indisponível neste navegador.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : 'audio/webm';

      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        // Small grace wait so final SpeechRecognition result flushes cleanly
        await new Promise((r) => window.setTimeout(r, 220));
        const capturedLocal = [
          speechFinalTextRef.current,
          speechInterimTextRef.current,
        ]
          .filter(Boolean)
          .join(' ')
          .trim();
        setLivePreview('');
        const blob = new Blob(chunksRef.current, { type: preferredMime });
        if (blob.size > 0 || capturedLocal.length > 0) {
          await processAudioBlob(blob, preferredMime, capturedLocal);
        }
      };
      mediaRecorderRef.current = recorder;
      setSeconds(0);
      setRecording(true);
      recorder.start();
    } catch {
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
      setError('Permissão de microfone recusada ou indisponível.');
    }
  };

  const stopRecording = () => {
    try {
      speechRecRef.current?.stop();
    } catch {
      // ignore
    }
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    } else if (recording) {
      setRecording(false);
      const capturedLocal = [speechFinalTextRef.current, speechInterimTextRef.current]
        .filter(Boolean)
        .join(' ')
        .trim();
      setLivePreview('');
      if (capturedLocal) {
        onTranscribed(polishNaturalLegalProse(capturedLocal, language));
      }
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setError('Máx. 15 MB.');
      return;
    }
    await processAudioBlob(file, file.type || 'audio/mp3');
  };

  const handleDocFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setError('Máx. 15 MB.');
      return;
    }
    setReadingFile(true);
    setError(null);
    setStatusHint(null);
    try {
      const parsed = await parseEvidenceFileLocally({
        file,
        ownerId: 'local',
        knownEmployees: [],
      });
      const extracted = (parsed.extractedText || '').trim();
      if (!extracted) {
        setError(
          parsed.ocrNotice ||
            'Não foi possível extrair texto legível deste ficheiro localmente.'
        );
        return;
      }
      const trimmed = extracted.slice(0, 6000);
      const polished = polishNaturalLegalProse(trimmed, language);
      onTranscribed(polished || trimmed);
      setStatusHint(
        language === 'en'
          ? `File "${file.name}" read & interpreted locally (${extracted.length} chars).`
          : language === 'fr'
            ? `Fichier « ${file.name} » lu et interprété localement (${extracted.length} car.).`
            : language === 'es'
              ? `Archivo «${file.name}» leído e interpretado localmente (${extracted.length} car.).`
              : `Ficheiro «${file.name}» lido e interpretado localmente pelo Sistema Offline (${extracted.length} caracteres).`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao ler e interpretar o ficheiro localmente.'
      );
    } finally {
      setReadingFile(false);
    }
  };

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {!recording ? (
          <button
            type="button"
            disabled={disabled || transcribing || readingFile}
            onClick={startRecording}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {transcribing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-900" />
            ) : (
              <Mic className="w-3.5 h-3.5 text-blue-900" />
            )}
            {transcribing ? dict.common.transcribingAudio : dict.common.recordAudio}
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg whitespace-nowrap shrink-0"
          >
            <Square className="w-3 h-3 fill-current" />
            <span className="font-mono tabular-nums">
              {dict.common.stopAudio} ({mm}:{ss})
            </span>
          </button>
        )}

        <button
          type="button"
          disabled={disabled || recording || transcribing || readingFile}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5 text-slate-500" />
          {dict.common.uploadAudio}
        </button>

        <button
          type="button"
          disabled={disabled || recording || transcribing || readingFile}
          onClick={() => docInputRef.current?.click()}
          title="PDF, DOCX, XLSX, CSV, TXT"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {readingFile ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-900" />
          ) : (
            <FileText className="w-3.5 h-3.5 text-blue-900" />
          )}
          {readingFile ? readingFileLabel : readFileLabel}
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={handleFileChange}
        />

        <input
          ref={docInputRef}
          type="file"
          accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.md"
          className="hidden"
          onChange={handleDocFileChange}
        />
      </div>

      {recording && livePreview && (
        <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 italic leading-relaxed">
          «{livePreview}»
        </p>
      )}
      {statusHint && !error && (
        <p className="text-[11px] text-emerald-700 font-medium">{statusHint}</p>
      )}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
