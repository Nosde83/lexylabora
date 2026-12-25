import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { AlertCircle, Mail, UserCheck } from 'lucide-react';
import { db, OperationType, reportFirestoreError } from '../firebase';
import {
  FOLLOWUP_ENTRY_TYPES,
  FOLLOWUP_PRIORITIES,
  FOLLOWUP_STATUSES,
  clampStr,
  type AppLanguage,
  type DisciplinaryProcess,
  type FollowUpEntryType,
  type FollowUpPriority,
  type FollowUpStatus,
  type ProcessFollowUp,
} from '../types';
import { I18N, tEnum } from '../utils/i18n';
import { formatDatePt, todayIso } from '../utils/lgtData';
import { Modal } from './Modal';
import { RichTextTextarea } from './RichTextTextarea';

export interface InstructorOption {
  name: string;
  email: string;
  roleLabel: string;
  department?: string;
  title?: string;
  signatureDataUrl?: string;
}

interface ReassignInstructorModalProps {
  open: boolean;
  onClose: () => void;
  workspaceOwnerId: string;
  currentUserName: string;
  currentUserEmail: string;
  language: AppLanguage;
  process: DisciplinaryProcess | null;
  instructorOptions: InstructorOption[];
  onReassigned?: (payload: {
    process: DisciplinaryProcess;
    newInstructor: InstructorOption;
    handoffNotes: string;
    dueDate: string;
    openGmail: boolean;
  }) => void;
}

export function ReassignInstructorModal({
  open,
  onClose,
  workspaceOwnerId,
  currentUserName,
  currentUserEmail,
  language,
  process,
  instructorOptions,
  onReassigned,
}: ReassignInstructorModalProps) {
  const dict = I18N[language];
  const [selectedEmail, setSelectedEmail] = useState('');
  const [handoffNotes, setHandoffNotes] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notifyViaGmail, setNotifyViaGmail] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && process) {
      const currentEmail = (process.instructorEmail || '').trim().toLowerCase();
      const firstOther = instructorOptions.find((o) => o.email !== currentEmail);
      setSelectedEmail(firstOther?.email || currentEmail || instructorOptions[0]?.email || '');
      setHandoffNotes('');
      setDueDate('');
      setNotifyViaGmail(true);
      setError(null);
    }
  }, [open, process, instructorOptions]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!process) return;
    const target = instructorOptions.find((o) => o.email === selectedEmail);
    if (!target) {
      setError(dict.assignments.lblNewInstructor);
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const followUpRef = doc(collection(db, 'processFollowUps'));
      const previousInstructor = process.instructorName || '—';
      const noteBody = handoffNotes.trim()
        ? handoffNotes.trim()
        : `Atribuição formal de instrução transferida de ${previousInstructor} para ${target.name} (${target.email}).`;

      // Atomically update instructor on DisciplinaryProcess and record Atribuição audit entry
      const batch = writeBatch(db);
      batch.update(doc(db, 'disciplinaryProcesses', process.id), {
        instructorName: clampStr(target.name, 120),
        instructorEmail: clampStr(target.email.trim().toLowerCase(), 120),
        updatedAt: serverTimestamp(),
      });
      batch.set(followUpRef, {
        ownerId: workspaceOwnerId,
        processId: process.id,
        processCode: clampStr(process.code, 40),
        employeeName: clampStr(process.employeeName, 160),
        entryType: 'Atribuição' as FollowUpEntryType,
        title: clampStr(`Instrutor designado: ${target.name}`, 160),
        notes: clampStr(noteBody, 3000),
        assignedToName: clampStr(target.name, 120),
        assignedToEmail: clampStr(target.email.trim().toLowerCase(), 120),
        authorName: clampStr(currentUserName || currentUserEmail, 120),
        authorEmail: clampStr(currentUserEmail.trim().toLowerCase(), 120),
        dueDate: clampStr(dueDate, 20),
        priority: 'Alta' as FollowUpPriority,
        status: (dueDate ? 'Pendente' : 'Concluído') as FollowUpStatus,
        completedAt: dueDate ? '' : todayIso(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      onClose();
      if (onReassigned) {
        onReassigned({
          process: {
            ...process,
            instructorName: target.name,
            instructorEmail: target.email,
          },
          newInstructor: target,
          handoffNotes: noteBody,
          dueDate,
          openGmail: notifyViaGmail,
        });
      }
    } catch (err) {
      setError(
        reportFirestoreError(err, OperationType.WRITE, `disciplinaryProcesses/${process.id}`)
      );
    } finally {
      setSaving(false);
    }
  };

  if (!process) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${dict.assignments.modalReassignTitle} (${process.code})`}
      subtitle={dict.assignments.modalReassignSub}
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            {dict.common.cancel}
          </button>
          <button
            type="submit"
            form="reassign-instructor-form"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
          >
            <UserCheck className="w-4 h-4" />
            {saving ? dict.common.saving : dict.assignments.confirmReassign}
          </button>
        </>
      }
    >
      <form id="reassign-instructor-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-slate-600">
            <span className="font-mono font-semibold text-blue-900">{process.code}</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-slate-900">{process.employeeName}</span>
            <span aria-hidden="true">·</span>
            <span>{process.employeeDepartment || '—'}</span>
          </div>
          <p className="text-slate-500">
            {dict.assignments.lblCurrentInstructor}:{' '}
            <strong className="text-slate-800">{process.instructorName}</strong>
            {process.instructorEmail ? ` (${process.instructorEmail})` : ''}
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            {dict.assignments.lblNewInstructor}
          </label>
          <select
            required
            value={selectedEmail}
            onChange={(e) => setSelectedEmail(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
          >
            {instructorOptions.map((opt) => (
              <option key={opt.email} value={opt.email}>
                {opt.name} — {opt.roleLabel} ({opt.email})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            {dict.assignments.lblNextFollowUpDate}
          </label>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            {dict.assignments.lblHandoffNotes}
          </label>
          <RichTextTextarea
            variant="compact"
            rows={4}
            language={language}
            value={handoffNotes}
            onChange={(nextVal) => setHandoffNotes(nextVal)}
            placeholder={dict.assignments.handoffPlaceholder}
          />
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={notifyViaGmail}
            onChange={(e) => setNotifyViaGmail(e.target.checked)}
            className="rounded border-slate-300 text-blue-900 focus:ring-blue-900"
          />
          <Mail className="w-4 h-4 text-blue-900 shrink-0" />
          <span>{dict.assignments.lblNotifyNewInstructor}</span>
        </label>
      </form>
    </Modal>
  );
}

interface FollowUpFormModalProps {
  open: boolean;
  onClose: () => void;
  workspaceOwnerId: string;
  currentUserName: string;
  currentUserEmail: string;
  isAdmin: boolean;
  language: AppLanguage;
  processes: DisciplinaryProcess[];
  instructorOptions: InstructorOption[];
  lockedProcess?: DisciplinaryProcess | null;
  editingFollowUp?: ProcessFollowUp | null;
  defaultEntryType?: FollowUpEntryType;
}

export function FollowUpFormModal({
  open,
  onClose,
  workspaceOwnerId,
  currentUserName,
  currentUserEmail,
  isAdmin,
  language,
  processes,
  instructorOptions,
  lockedProcess,
  editingFollowUp,
  defaultEntryType = 'Acompanhamento',
}: FollowUpFormModalProps) {
  const dict = I18N[language];
  const [processId, setProcessId] = useState('');
  const [entryType, setEntryType] = useState<FollowUpEntryType>(defaultEntryType);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [assignedToEmail, setAssignedToEmail] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<FollowUpPriority>('Normal');
  const [status, setStatus] = useState<FollowUpStatus>('Pendente');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingFollowUp) {
      setProcessId(editingFollowUp.processId);
      setEntryType(editingFollowUp.entryType);
      setTitle(editingFollowUp.title);
      setNotes(editingFollowUp.notes);
      setAssignedToEmail((editingFollowUp.assignedToEmail || '').trim().toLowerCase());
      setDueDate(editingFollowUp.dueDate || '');
      setPriority(editingFollowUp.priority);
      setStatus(editingFollowUp.status);
    } else {
      const targetProc = lockedProcess || processes[0] || null;
      setProcessId(targetProc?.id || '');
      setEntryType(defaultEntryType);
      setTitle('');
      setNotes('');
      setAssignedToEmail(
        (targetProc?.instructorEmail || currentUserEmail || '').trim().toLowerCase()
      );
      setDueDate('');
      setPriority(defaultEntryType === 'Cobrança' ? 'Alta' : 'Normal');
      setStatus('Pendente');
    }
  }, [open, editingFollowUp, lockedProcess, processes, defaultEntryType, currentUserEmail]);

  const handleProcessChange = (nextProcId: string) => {
    setProcessId(nextProcId);
    const proc = processes.find((p) => p.id === nextProcId);
    if (proc?.instructorEmail) {
      setAssignedToEmail(proc.instructorEmail.trim().toLowerCase());
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedProc = lockedProcess || processes.find((p) => p.id === processId);
    if (!selectedProc) {
      setError(dict.assignments.lblSelectProcess);
      return;
    }
    if (!title.trim()) {
      setError(dict.assignments.lblFollowUpTitle);
      return;
    }

    const responsible = instructorOptions.find((o) => o.email === assignedToEmail);
    const respName =
      responsible?.name || selectedProc.instructorName || currentUserName || 'Instrutor';
    const respEmail = (
      responsible?.email ||
      selectedProc.instructorEmail ||
      currentUserEmail
    )
      .trim()
      .toLowerCase();

    setSaving(true);
    setError(null);

    try {
      if (editingFollowUp) {
        const nextCompletedAt =
          status === 'Concluído' ? editingFollowUp.completedAt || todayIso() : '';
        if (isAdmin) {
          await updateDoc(doc(db, 'processFollowUps', editingFollowUp.id), {
            entryType,
            title: clampStr(title, 160),
            notes: clampStr(notes, 3000),
            assignedToName: clampStr(respName, 120),
            assignedToEmail: clampStr(respEmail, 120),
            dueDate: clampStr(dueDate, 20),
            priority,
            status,
            completedAt: clampStr(nextCompletedAt, 20),
            updatedAt: serverTimestamp(),
          });
        } else {
          // Tier 2 update keys permitted by firestore.rules
          await updateDoc(doc(db, 'processFollowUps', editingFollowUp.id), {
            notes: clampStr(notes, 3000),
            dueDate: clampStr(dueDate, 20),
            status,
            completedAt: clampStr(nextCompletedAt, 20),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        const ref = doc(collection(db, 'processFollowUps'));
        const safeType: FollowUpEntryType =
          !isAdmin && entryType === 'Atribuição' ? 'Acompanhamento' : entryType;
        await setDoc(ref, {
          ownerId: workspaceOwnerId,
          processId: selectedProc.id,
          processCode: clampStr(selectedProc.code, 40),
          employeeName: clampStr(selectedProc.employeeName, 160),
          entryType: safeType,
          title: clampStr(title, 160),
          notes: clampStr(notes, 3000),
          assignedToName: clampStr(respName, 120),
          assignedToEmail: clampStr(respEmail, 120),
          authorName: clampStr(currentUserName || currentUserEmail, 120),
          authorEmail: clampStr(currentUserEmail.trim().toLowerCase(), 120),
          dueDate: clampStr(dueDate, 20),
          priority,
          status,
          completedAt: status === 'Concluído' ? todayIso() : '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      onClose();
    } catch (err) {
      setError(
        reportFirestoreError(
          err,
          editingFollowUp ? OperationType.UPDATE : OperationType.CREATE,
          editingFollowUp ? `processFollowUps/${editingFollowUp.id}` : 'processFollowUps'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const canEditStructure = !editingFollowUp || isAdmin;
  const availableTypes = isAdmin
    ? FOLLOWUP_ENTRY_TYPES
    : FOLLOWUP_ENTRY_TYPES.filter((t) => t !== 'Atribuição');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        editingFollowUp
          ? dict.assignments.modalFollowUpEditTitle
          : dict.assignments.modalFollowUpNewTitle
      }
      subtitle={dict.assignments.modalFollowUpSub}
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            {dict.common.cancel}
          </button>
          <button
            type="submit"
            form="followup-form"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-900 hover:bg-blue-800 rounded-lg disabled:opacity-50"
          >
            {saving ? dict.common.saving : dict.assignments.saveFollowUp}
          </button>
        </>
      }
    >
      <form id="followup-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {dict.assignments.lblSelectProcess}
            </label>
            {lockedProcess || editingFollowUp ? (
              <input
                type="text"
                disabled
                value={
                  lockedProcess
                    ? `${lockedProcess.code} — ${lockedProcess.employeeName} (${lockedProcess.instructorName})`
                    : `${editingFollowUp?.processCode} — ${editingFollowUp?.employeeName}`
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 bg-slate-50 rounded-lg text-slate-700"
              />
            ) : (
              <select
                required
                value={processId}
                onChange={(e) => handleProcessChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
              >
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.employeeName} ({p.instructorName})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {dict.assignments.lblEntryType}
            </label>
            <select
              disabled={!canEditStructure}
              value={entryType}
              onChange={(e) => setEntryType(e.target.value as FollowUpEntryType)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50 focus:outline-none focus:border-blue-900"
            >
              {availableTypes.map((t) => (
                <option key={t} value={t}>
                  {tEnum(language, 'followUpType', t)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {dict.assignments.lblResponsible}
            </label>
            <select
              disabled={!canEditStructure}
              value={assignedToEmail}
              onChange={(e) => setAssignedToEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50 focus:outline-none focus:border-blue-900"
            >
              {!instructorOptions.some((o) => o.email === assignedToEmail) && assignedToEmail && (
                <option value={assignedToEmail}>{assignedToEmail}</option>
              )}
              {instructorOptions.map((opt) => (
                <option key={opt.email} value={opt.email}>
                  {opt.name} ({opt.roleLabel})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {dict.assignments.lblFollowUpTitle}
            </label>
            <input
              type="text"
              required
              disabled={!canEditStructure}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={dict.assignments.followUpTitlePlaceholder}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50 focus:outline-none focus:border-blue-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {dict.assignments.lblDueDate}
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.assignments.lblPriority}
              </label>
              <select
                disabled={!canEditStructure}
                value={priority}
                onChange={(e) => setPriority(e.target.value as FollowUpPriority)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50 focus:outline-none focus:border-blue-900"
              >
                {FOLLOWUP_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {tEnum(language, 'followUpPriority', p)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {dict.common.status}
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as FollowUpStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-900"
              >
                {FOLLOWUP_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {tEnum(language, 'followUpStatus', st)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {dict.assignments.lblFollowUpNotes}
            </label>
            <RichTextTextarea
              variant="compact"
              rows={4}
              language={language}
              value={notes}
              onChange={(nextVal) => setNotes(nextVal)}
              placeholder={dict.assignments.followUpNotesPlaceholder}
            />
          </div>
        </div>

        {editingFollowUp?.completedAt && (
          <p className="text-xs text-emerald-700 font-medium">
            {dict.assignments.completedLabel}: {formatDatePt(editingFollowUp.completedAt)}
          </p>
        )}
      </form>
    </Modal>
  );
}
