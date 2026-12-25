import React, { useRef, useState } from 'react';
import { Eraser, Upload } from 'lucide-react';
import { compressImageToDataUrl } from '../utils/lgtData';
import { ConfirmActionModal } from './ConfirmActionModal';

export interface SignaturePadBoxProps {
  value: string;
  onChange: (dataUrl: string) => void;
  placeholder?: string;
  uploadLabel?: string;
  clearLabel?: string;
}

export function SignaturePadBox({
  value,
  onChange,
  placeholder,
  uploadLabel,
  clearLabel,
}: SignaturePadBoxProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const [padError, setPadError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getPoint(e);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleUp = () => {
    if (!isDrawingRef.current || !canvasRef.current) return;
    isDrawingRef.current = false;
    onChange(canvasRef.current.toDataURL('image/png'));
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    onChange('');
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPadError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, 360, 140);
      onChange(dataUrl);
    } catch (err: unknown) {
      setPadError(err instanceof Error ? err.message : 'Formato de imagem inválido.');
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="theme-light-paper relative h-32 border border-slate-200 rounded-lg bg-white overflow-hidden">
        {value ? (
          <div className="h-full w-full flex items-center justify-center p-3 bg-white">
            <img
              src={value}
              alt="Assinatura digitalizada"
              referrerPolicy="no-referrer"
              className="max-h-24 max-w-full object-contain"
            />
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            width={360}
            height={140}
            onPointerDown={handleDown}
            onPointerMove={handleMove}
            onPointerUp={handleUp}
            className="w-full h-full touch-none cursor-crosshair bg-white"
          />
        )}
        {!value && (
          <span className="pointer-events-none absolute bottom-1.5 left-2.5 text-[10px] text-slate-400">
            {placeholder || 'Desenhe a assinatura aqui'}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap">
          <Upload className="w-3.5 h-3.5 shrink-0" />
          {uploadLabel || 'Carregar Imagem'}
          <input type="file" accept="image/*" className="hidden" onChange={handleUpload} />
        </label>
        <button
          type="button"
          onClick={() => setConfirmClear(true)}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
        >
          <Eraser className="w-3.5 h-3.5 shrink-0" />
          {clearLabel || 'Limpar'}
        </button>
      </div>
      {padError && <p className="text-xs text-red-700">{padError}</p>}

      <ConfirmActionModal
        open={confirmClear}
        title="Limpar Assinatura"
        message="Tem a certeza de que pretende apagar a assinatura digitalizada actual?"
        confirmLabel="Confirmar"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          handleClear();
          setConfirmClear(false);
        }}
      />
    </div>
  );
}
