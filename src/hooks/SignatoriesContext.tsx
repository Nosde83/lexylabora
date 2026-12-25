import React, { createContext, useCallback, useContext, useMemo } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, OperationType, reportFirestoreError } from '../firebase';
import {
  clampStr,
  type CompanySettings,
  type DocumentSignatory,
  type DocumentSignatureEntry,
  type TeamMember,
} from '../types';

export interface SaveSignatoryInput {
  id?: string;
  name: string;
  role: string;
  department?: string;
  signatureDataUrl?: string;
  isDefault?: boolean;
  active?: boolean;
}

export interface SignatoriesContextValue {
  workspaceOwnerId: string;
  signatories: DocumentSignatory[];
  activeSignatories: DocumentSignatory[];
  defaultAdditionalSignatories: DocumentSignatureEntry[];
  teamMembers: TeamMember[];
  company: CompanySettings | null;
  saveSignatory: (input: SaveSignatoryInput) => Promise<DocumentSignatory>;
  deleteSignatory: (signatoryId: string) => Promise<void>;
}

const DEFAULT_CONTEXT: SignatoriesContextValue = {
  workspaceOwnerId: '',
  signatories: [],
  activeSignatories: [],
  defaultAdditionalSignatories: [],
  teamMembers: [],
  company: null,
  saveSignatory: async () => {
    throw new Error('Contexto de signatários indisponível.');
  },
  deleteSignatory: async () => {
    throw new Error('Contexto de signatários indisponível.');
  },
};

const SignatoriesContext = createContext<SignatoriesContextValue>(DEFAULT_CONTEXT);

interface SignatoriesProviderProps {
  workspaceOwnerId: string;
  signatories: DocumentSignatory[];
  teamMembers: TeamMember[];
  company: CompanySettings;
  children: React.ReactNode;
}

export function SignatoriesProvider({
  workspaceOwnerId,
  signatories,
  teamMembers,
  company,
  children,
}: SignatoriesProviderProps) {
  const activeSignatories = useMemo(
    () => signatories.filter((s) => s.active !== false),
    [signatories]
  );

  const defaultAdditionalSignatories = useMemo<DocumentSignatureEntry[]>(
    () =>
      activeSignatories
        .filter((s) => s.isDefault)
        .map((s) => ({
          id: s.id,
          name: s.name,
          role: s.role,
          headerLabel: s.department || 'Signatário',
          signatureDataUrl: s.signatureDataUrl || undefined,
        })),
    [activeSignatories]
  );

  const saveSignatory = useCallback(
    async (input: SaveSignatoryInput): Promise<DocumentSignatory> => {
      if (!workspaceOwnerId) {
        throw new Error('Sessão de organização indisponível para guardar signatário.');
      }
      const cleanName = clampStr(input.name, 120);
      const cleanRole = clampStr(input.role, 120);
      if (!cleanName || !cleanRole) {
        throw new Error('Indique o nome completo e o cargo/função do signatário.');
      }
      const cleanDepartment = clampStr(input.department || '', 100);
      const rawSig = (input.signatureDataUrl || '').trim();
      const cleanSig =
        rawSig && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(rawSig)
          ? rawSig.slice(0, 150000)
          : '';
      const isDefault = Boolean(input.isDefault);
      const active = input.active !== false;

      if (input.id) {
        try {
          await updateDoc(doc(db, 'documentSignatories', input.id), {
            name: cleanName,
            role: cleanRole,
            department: cleanDepartment,
            signatureDataUrl: cleanSig,
            isDefault,
            active,
            updatedAt: serverTimestamp(),
          });
          return {
            id: input.id,
            ownerId: workspaceOwnerId,
            name: cleanName,
            role: cleanRole,
            department: cleanDepartment,
            signatureDataUrl: cleanSig,
            isDefault,
            active,
          };
        } catch (err) {
          throw new Error(
            reportFirestoreError(err, OperationType.UPDATE, `documentSignatories/${input.id}`)
          );
        }
      }

      try {
        const ref = await addDoc(collection(db, 'documentSignatories'), {
          ownerId: workspaceOwnerId,
          name: cleanName,
          role: cleanRole,
          department: cleanDepartment,
          signatureDataUrl: cleanSig,
          isDefault,
          active,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return {
          id: ref.id,
          ownerId: workspaceOwnerId,
          name: cleanName,
          role: cleanRole,
          department: cleanDepartment,
          signatureDataUrl: cleanSig,
          isDefault,
          active,
        };
      } catch (err) {
        throw new Error(
          reportFirestoreError(err, OperationType.CREATE, 'documentSignatories')
        );
      }
    },
    [workspaceOwnerId]
  );

  const deleteSignatory = useCallback(async (signatoryId: string): Promise<void> => {
    try {
      await deleteDoc(doc(db, 'documentSignatories', signatoryId));
    } catch (err) {
      throw new Error(
        reportFirestoreError(err, OperationType.DELETE, `documentSignatories/${signatoryId}`)
      );
    }
  }, []);

  const value = useMemo<SignatoriesContextValue>(
    () => ({
      workspaceOwnerId,
      signatories,
      activeSignatories,
      defaultAdditionalSignatories,
      teamMembers,
      company,
      saveSignatory,
      deleteSignatory,
    }),
    [
      workspaceOwnerId,
      signatories,
      activeSignatories,
      defaultAdditionalSignatories,
      teamMembers,
      company,
      saveSignatory,
      deleteSignatory,
    ]
  );

  return <SignatoriesContext.Provider value={value}>{children}</SignatoriesContext.Provider>;
}

export function useSignatories(): SignatoriesContextValue {
  return useContext(SignatoriesContext);
}
