import React, { useRef, useState } from 'react';
import { collection, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { auth, db, OperationType, reportFirestoreError } from '../firebase';
import {
  clampStr,
  type LegislationSource,
  type LegislationSourceType,
} from '../types';
import { Modal } from './Modal';
import { FloatingActionButton } from './FloatingActionButton';

interface LegislationSettingsPanelProps {
  workspaceOwnerId: string;
  currentUserName: string;
  currentUserEmail: string;
  isAdmin: boolean;
  canPermanentlyDelete?: boolean;
  sources: LegislationSource[];
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler o ficheiro.'));
    reader.onload = () => {
      const raw = String(reader.result || '');
      const idx = raw.indexOf(',');
      resolve(idx >= 0 ? raw.slice(idx + 1) : raw);
    };
    reader.readAsDataURL(file);
  });
}

export function LegislationSettingsPanel({
  workspaceOwnerId,
  currentUserName,
  currentUserEmail,
  isAdmin,
  canPermanentlyDelete,
  sources,
}: LegislationSettingsPanelProps) {
  const canDelete = canPermanentlyDelete ?? isAdmin;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LegislationSource | null>(null);
  const [saving, setSaving] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LegislationSource | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    title: '',
    diplomaRef: '',
    sourceType: 'attachment' as LegislationSourceType,
    url: '',
    fileName: '',
    fileMime: '',
    contentText: '',
    active: true,
  });

  const openCreate = (defaultType: LegislationSourceType = 'attachment') => {
    setEditing(null);
    setError(null);
    setForm({
      title: '',
      diplomaRef: '',
      sourceType: defaultType,
      url: '',
      fileName: '',
      fileMime: '',
      contentText: '',
      active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (item: LegislationSource) => {
    setEditing(item);
    setError(null);
    setForm({
      title: item.title,
      diplomaRef: item.diplomaRef,
      sourceType: item.sourceType,
      url: item.url,
      fileName: item.fileName,
      fileMime: item.fileMime,
      contentText: item.contentText,
      active: item.active,
    });
    setModalOpen(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setError('O ficheiro excede o limite de 6 MB.');
      return;
    }

    setExtracting(true);
    setError(null);
    const defaultTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();

    try {
      const lower = file.name.toLowerCase();
      // Fast client-side read for plain text formats (works even 100% offline!)
      if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv')) {
        const text = (await file.text()).trim().slice(0, 75000);
        setForm((prev) => ({
          ...prev,
          sourceType: 'attachment',
          title: prev.title || defaultTitle,
          fileName: file.name,
          fileMime: file.type || 'text/plain',
          contentText: text,
        }));
        return;
      }

      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error('Sessão inválida para extrair o ficheiro.');
      }
      const fileBase64 = await fileToBase64(file);
      const resp = await fetch('/api/legislation/extract', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          mode: 'file',
          fileName: file.name,
          mimeType: file.type || '',
          fileBase64,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        title?: string;
        text?: string;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Não foi possível extrair texto do ficheiro.');
      }

      setForm((prev) => ({
        ...prev,
        sourceType: 'attachment',
        title: prev.title || data.title || defaultTitle,
        fileName: file.name,
        fileMime: file.type || '',
        contentText: (data.text || '').slice(0, 75000),
      }));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao processar anexo. Pode colar o texto dos artigos manualmente.'
      );
      setForm((prev) => ({
        ...prev,
        sourceType: 'attachment',
        title: prev.title || defaultTitle,
        fileName: file.name,
        fileMime: file.type || '',
      }));
    } finally {
      setExtracting(false);
    }
  };

  const handleFetchLink = async () => {
    const cleanUrl = form.url.trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      setError('Indique um link válido começado por https:// ou http://.');
      return;
    }
    setExtracting(true);
    setError(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error('Sessão inválida.');
      }
      const resp = await fetch('/api/legislation/extract', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ mode: 'url', url: cleanUrl }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        title?: string;
        text?: string;
        note?: string;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Não foi possível ler o link indicado.');
      }
      setForm((prev) => ({
        ...prev,
        title: prev.title || data.title || cleanUrl,
        contentText: data.text ? data.text.slice(0, 75000) : prev.contentText,
      }));
      if (data.note) setError(data.note);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao extrair conteúdo do link.');
    } finally {
      setExtracting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!form.title.trim()) {
      setError('Indique o título do diploma ou documento legal.');
      return;
    }
    if (form.sourceType === 'link' && !/^https?:\/\//i.test(form.url.trim())) {
      setError('Indique um endereço http:// ou https:// válido.');
      return;
    }
    setSaving(true);
    setError(null);

    try {
      const basePayload = {
        ownerId: workspaceOwnerId,
        title: clampStr(form.title, 180),
        diplomaRef: clampStr(form.diplomaRef, 120),
        sourceType: form.sourceType,
        url: form.url.trim() ? clampStr(form.url.trim(), 500) : '',
        fileName: clampStr(form.fileName, 180),
        fileMime: clampStr(form.fileMime, 100),
        contentText: clampStr(form.contentText, 78000),
        active: Boolean(form.active),
        uploadedByName: clampStr(currentUserName || currentUserEmail, 120),
        uploadedByEmail: clampStr(currentUserEmail.toLowerCase(), 120),
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'legislationSources', editing.id), basePayload);
      } else {
        const ref = doc(collection(db, 'legislationSources'));
        await setDoc(ref, {
          ...basePayload,
          createdAt: serverTimestamp(),
        });
      }
      setModalOpen(false);
    } catch (err) {
      setError(reportFirestoreError(err, OperationType.WRITE, 'legislationSources'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: LegislationSource) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'legislationSources', item.id), {
        active: !item.active,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setError(reportFirestoreError(err, OperationType.UPDATE, `legislationSources/${item.id}`));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !isAdmin) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'legislationSources', deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(reportFirestoreError(err, OperationType.DELETE, `legislationSources/${deleteTarget.id}`));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-2.5">
            <BookOpen className="w-5 h-5 text-blue-900 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Legislação Vigente & Normas Internas
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Carregue anexos (PDF, DOC, DOCX, TXT) ou links oficiais (ex.: Código Penal, Código
                Civil, Regulamento Interno) para reforçar o enquadramento disciplinar, civil e penal
                offline, online e na Lexxina.
              </p>
            </div>
          </div>
        </div>

        {isAdmin && (
          <FloatingActionButton
            label="Nova Fonte Legal"
            shortLabel="Nova Fonte"
            environment="hr"
            actions={[
              {
                id: 'leg-attachment',
                label: 'Carregar Anexo (PDF/DOC/DOCX/TXT)',
                shortLabel: 'Carregar Anexo',
                icon: <Upload className="w-3.5 h-3.5" />,
                onClick: () => openCreate('attachment'),
              },
              {
                id: 'leg-link',
                label: 'Adicionar Link Oficial',
                shortLabel: 'Adicionar Link',
                icon: <Globe className="w-3.5 h-3.5" />,
                onClick: () => openCreate('link'),
              },
            ]}
          />
        )}

        {/* Built-in Legislação Laboral Vigente Core Indicator */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900">
              Legislação Laboral Vigente</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Base legal nativa activa por defeito (Arts. 85.º–95.º, 146.º–152.º, 281.º–282.º).
            </p>
          </div>
          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md shrink-0">
            Activa
          </span>
        </div>

        {sources.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl">
            <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">
              Sem diplomas complementares carregados
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Adicione Regulamento Interno, Decretos Presidenciais, Acordos Colectivos ou links
              oficiais.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {sources.map((src) => (
              <div
                key={src.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {src.sourceType === 'link' ? (
                      <Globe className="w-4 h-4 text-blue-800 shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {src.title}
                    </span>
                    {src.diplomaRef && (
                      <span className="text-[11px] font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                        {src.diplomaRef}
                      </span>
                    )}
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                        src.active
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {src.active ? 'Activa' : 'Inactiva'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    {src.fileName && <span className="font-mono">{src.fileName}</span>}
                    {src.url && (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-900 hover:underline truncate max-w-xs"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        {src.url}
                      </a>
                    )}
                    <span>
                      {src.contentText
                        ? `${src.contentText.length.toLocaleString('pt-PT')} caracteres indexados`
                        : 'Sem texto extraído'}
                    </span>
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(src)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
                    >
                      {src.active ? 'Desactivar' : 'Activar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(src)}
                      title="Editar"
                      className="p-1.5 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded-lg"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(src)}
                        title="Apagar"
                        className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add / Edit Legislation Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          if (saving) return;
          setModalOpen(false);
        }}
        title={editing ? 'Editar Fonte de Legislação' : 'Nova Fonte de Legislação'}
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="legislation-source-form"
              disabled={saving || extracting}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Guardar
            </button>
          </>
        }
      >
        <form id="legislation-source-form" onSubmit={handleSave} className="space-y-4">
          {error && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Source Type Switch */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'attachment', label: 'Anexo (PDF/DOC/DOCX)' },
                { id: 'link', label: 'Link Oficial (URL)' },
                { id: 'text', label: 'Texto / Artigos' },
              ] as { id: LegislationSourceType; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, sourceType: opt.id }))}
                className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                  form.sourceType === opt.id
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Título do Diploma / Norma *
              </label>
              <input
                type="text"
                required
                maxLength={180}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Ex.: Regulamento Interno ou Decreto Presidencial"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Referência / Diploma Legal
              </label>
              <input
                type="text"
                maxLength={120}
                value={form.diplomaRef}
                onChange={(e) => setForm({ ...form, diplomaRef: e.target.value })}
                placeholder="Ex.: Legislação Laboral Vigente ou D.P. n.º 152/24"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
              />
            </div>
          </div>

          {form.sourceType === 'attachment' && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                <p className="font-semibold text-slate-900">
                  {form.fileName || 'Seleccionar documento (PDF, DOC, DOCX, TXT, MD)'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  O texto é extraído automaticamente para reforçar advertências, processos
                  disciplinares e enquadramento civil/penal.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.txt,.md,.csv,.html,.htm"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={extracting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg shrink-0"
              >
                {extracting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                {extracting ? 'A extrair...' : 'Escolher Ficheiro'}
              </button>
            </div>
          )}

          {form.sourceType === 'link' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Endereço Oficial (URL) *
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  placeholder="https://..."
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
                />
                <button
                  type="button"
                  disabled={extracting || !form.url.trim()}
                  onClick={() => void handleFetchLink()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg disabled:opacity-50 shrink-0"
                >
                  {extracting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Globe className="w-3.5 h-3.5" />
                  )}
                  Ler Link
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Artigos / Texto Jurídico Indexado
            </label>
            <textarea
              rows={8}
              maxLength={78000}
              value={form.contentText}
              onChange={(e) => setForm({ ...form, contentText: e.target.value })}
              placeholder="Cole ou reveja aqui o texto dos artigos relevantes (ex.: Artigo 12.º — ...)"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
              className="rounded border-slate-300 text-blue-900"
            />
            Activa para geração de documentos e consultas Lexxina
          </label>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Apagar Fonte de Legislação"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDelete()}
              className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
            >
              {deleting ? 'A apagar...' : 'Apagar'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Pretende apagar <strong>{deleteTarget?.title}</strong> da biblioteca de legislação?
        </p>
      </Modal>
    </div>
  );
}
