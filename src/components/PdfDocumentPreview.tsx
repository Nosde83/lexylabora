import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Maximize2,
  RefreshCw,
} from 'lucide-react';
import { Modal } from './Modal';
import {
  dataUrlToBlob,
  parseChunkedPdfUrl,
  triggerBlobUrlDownload,
  triggerDataUrlDownload,
} from '../utils/workerCrypto';
import {
  getCachedVitrinaFileBlobUrl,
  loadChunkedVitrinaFileBlobUrl,
} from '../utils/workerPortalService';

function formatPdfSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export interface PdfDocumentPreviewProps {
  vitrinaKey?: string;
  url: string;
  fileName?: string;
  caption?: string;
  defaultExpanded?: boolean;
  heightClass?: string;
}

export const PdfDocumentPreview: React.FC<PdfDocumentPreviewProps> = ({
  vitrinaKey = '',
  url,
  fileName = 'comunicado.pdf',
  caption = '',
  defaultExpanded = true,
  heightClass = 'h-[480px] sm:h-[580px]',
}) => {
  const parsedChunked = useMemo(() => parseChunkedPdfUrl(url), [url]);
  const isInlineDataPdf = url.startsWith('data:application/pdf;base64,');
  const isDirectBlob = url.startsWith('blob:');

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(() => {
    if (isDirectBlob) return url;
    if (parsedChunked && vitrinaKey) {
      return getCachedVitrinaFileBlobUrl(vitrinaKey, url);
    }
    return null;
  });
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  // Convert inline base64 PDF data URLs to native Blob URLs so browser iframes render all pages cleanly
  useEffect(() => {
    if (isDirectBlob) {
      setBlobUrl(url);
      setLoadError('');
      return;
    }
    if (!isInlineDataPdf) return;
    const blob = dataUrlToBlob(url);
    if (!blob) {
      setLoadError('Não foi possível preparar a pré-visualização deste documento PDF.');
      return;
    }
    const created = URL.createObjectURL(blob);
    setBlobUrl(created);
    setLoadError('');
    return () => {
      try {
        URL.revokeObjectURL(created);
      } catch {
        // ignore
      }
    };
  }, [url, isDirectBlob, isInlineDataPdf]);

  // Auto-load chunked PDFs from Firestore when preview is expanded or fullscreen is opened
  useEffect(() => {
    if (!parsedChunked || !vitrinaKey) return;
    if (!expanded && !fullscreenOpen) return;
    const cached = getCachedVitrinaFileBlobUrl(vitrinaKey, url);
    if (cached) {
      setBlobUrl(cached);
      setLoadError('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    loadChunkedVitrinaFileBlobUrl(vitrinaKey, url)
      .then((resolved) => {
        if (!cancelled) {
          setBlobUrl(resolved);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Não foi possível carregar o documento PDF. Tente novamente.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [parsedChunked, vitrinaKey, url, expanded, fullscreenOpen, reloadNonce]);

  const handleDownload = async () => {
    const safeName = (fileName || 'comunicado.pdf').toLowerCase().endsWith('.pdf')
      ? fileName || 'comunicado.pdf'
      : `${fileName || 'comunicado'}.pdf`;

    if (isInlineDataPdf) {
      try {
        triggerDataUrlDownload(url, safeName);
        return;
      } catch {
        // fallback to blobUrl below
      }
    }

    if (blobUrl) {
      triggerBlobUrlDownload(blobUrl, safeName);
      return;
    }

    if (parsedChunked && vitrinaKey) {
      setLoading(true);
      setLoadError('');
      try {
        const resolved = await loadChunkedVitrinaFileBlobUrl(vitrinaKey, url);
        setBlobUrl(resolved);
        triggerBlobUrlDownload(resolved, safeName);
      } catch (err: unknown) {
        setLoadError(
          err instanceof Error ? err.message : 'Não foi possível descarregar o documento PDF.'
        );
      } finally {
        setLoading(false);
      }
    }
  };

  const sizeLabel = parsedChunked
    ? formatPdfSize(parsedChunked.sizeBytes)
    : isInlineDataPdf
      ? formatPdfSize(Math.round((url.length * 3) / 4))
      : '';

  const viewerSrc = blobUrl ? `${blobUrl}#view=FitH&navpanes=0` : '';

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {/* Document Header Bar */}
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {fileName || 'Comunicado Oficial.pdf'}
              </p>
              <p className="text-[11px] text-slate-500">
                Documento PDF{sizeLabel ? ` · ${sizeLabel}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 whitespace-nowrap shrink-0 transition-colors"
            >
              {expanded ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {expanded ? 'Recolher' : 'Pré-visualizar'}
            </button>

            <button
              type="button"
              onClick={() => setFullscreenOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 whitespace-nowrap shrink-0 transition-colors"
              title="Abrir documento em ecrã completo"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Ecrã Completo
            </button>

            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Descarregar PDF
            </button>
          </div>
        </div>

        {/* Inline Full-Document Preview Stage */}
        {expanded && (
          <div className={`w-full ${heightClass} bg-slate-100 relative`}>
            {loading ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2.5 text-slate-600 p-6 text-center">
                <Loader2 className="w-7 h-7 animate-spin text-blue-700" />
                <p className="text-xs font-medium">
                  A carregar documento completo{sizeLabel ? ` (${sizeLabel})` : ''}...
                </p>
              </div>
            ) : loadError ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-xs text-rose-700 max-w-md">{loadError}</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReloadNonce((n) => n + 1)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Tentar novamente
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownload()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Descarregar PDF
                  </button>
                </div>
              </div>
            ) : viewerSrc ? (
              <iframe
                src={viewerSrc}
                title={`Pré-visualização do documento ${fileName}`}
                className="w-full h-full border-0 block bg-slate-200"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-500 p-6 text-center">
                <FileText className="w-8 h-8 text-slate-300" />
                <p className="text-xs">A preparar a pré-visualização do documento...</p>
              </div>
            )}
          </div>
        )}

        {caption && (
          <p className="px-3.5 py-2 text-xs text-slate-600 bg-white border-t border-slate-100">
            {caption}
          </p>
        )}
      </div>

      {/* Fullscreen PDF Reader Modal (explicit X close button, never closes on backdrop click) */}
      <Modal
        open={fullscreenOpen}
        onClose={() => setFullscreenOpen(false)}
        title={fileName || 'Pré-visualização do Comunicado (PDF)'}
        subtitle={`Leitura integral do documento${sizeLabel ? ` · ${sizeLabel}` : ''}`}
        size="2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFullscreenOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              Descarregar PDF
            </button>
          </>
        }
      >
        <div className="w-full h-[72vh] rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
          {loading ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2.5 text-slate-600">
              <Loader2 className="w-7 h-7 animate-spin text-blue-700" />
              <p className="text-xs font-medium">A carregar documento completo...</p>
            </div>
          ) : viewerSrc ? (
            <iframe
              src={viewerSrc}
              title={`Leitura completa de ${fileName}`}
              className="w-full h-full border-0 block bg-slate-200"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-500 p-6 text-center">
              <p className="text-xs text-rose-700">
                {loadError || 'Pré-visualização indisponível neste dispositivo.'}
              </p>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
};
