import React, { useEffect, useState } from 'react';
import { Check, CheckCircle2, Loader2, RefreshCw, Sparkles, Wrench, X } from 'lucide-react';
import { getChangesForEnvironment } from '../utils/appReleaseNotes';
import {
  acceptAppUpdate,
  getAppUpdateState,
  rejectAppUpdate,
  subscribeAppUpdate,
  type AppUpdateState,
} from '../utils/appUpdateChannel';
import { getEffectiveEnvironment, PWA_ENV_CONFIG } from '../utils/pwaIsolation';

export const AppUpdateModal: React.FC = () => {
  const [updateState, setUpdateState] = useState<AppUpdateState>(getAppUpdateState);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    return subscribeAppUpdate(setUpdateState);
  }, []);

  if (!updateState.available) {
    return null;
  }

  const activeEnv = getEffectiveEnvironment();
  const envCfg = PWA_ENV_CONFIG[activeEnv];
  const isWorkerEnv = activeEnv === 'worker';
  const envLabel = isWorkerEnv ? 'Portal do Trabalhador' : 'Administração & RH';
  const { releaseNotes, requiresReload } = updateState;
  const changeList = getChangesForEnvironment(releaseNotes, activeEnv);

  const handleAccept = async () => {
    setUpdating(true);
    try {
      await acceptAppUpdate();
    } finally {
      setUpdating(false);
    }
  };

  const handleReject = () => {
    if (updating) return;
    rejectAppUpdate();
  };

  const headerBgClass = isWorkerEnv
    ? 'bg-emerald-950 text-white'
    : activeEnv === 'admin'
    ? 'bg-[#0d1629] text-white'
    : 'bg-slate-900 text-white';

  const primaryBtnClass = isWorkerEnv
    ? 'bg-emerald-700 hover:bg-emerald-800'
    : 'bg-blue-900 hover:bg-blue-800';

  const versionMeta = [releaseNotes.versionLabel, releaseNotes.releaseDate]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className="no-print fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lexlabora-update-title"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
        <div className={`${headerBgClass} px-5 py-4 flex items-start justify-between gap-3`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl overflow-hidden border border-white/20 shadow-sm shrink-0 bg-white flex items-center justify-center">
              <img
                src={envCfg.icon192}
                alt={envCfg.shortName}
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                <h3
                  id="lexlabora-update-title"
                  className="font-display text-sm font-bold tracking-tight"
                >
                  Correcções e Actualizações
                </h3>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {envLabel}
                {versionMeta ? ` · ${versionMeta}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={updating}
            onClick={handleReject}
            className="p-1 text-slate-400 hover:text-white rounded-lg disabled:opacity-40"
            aria-label="Agora não"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          {releaseNotes.summary && (
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              {releaseNotes.summary}
            </p>
          )}

          {changeList.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                O que foi corrigido e actualizado
              </div>
              <ul className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {changeList.map((item, idx) => {
                  const isFix = item.kind === 'corrigido';
                  return (
                    <li
                      key={`${item.kind}-${idx}`}
                      className="flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed"
                    >
                      <span
                        className={`mt-0.5 shrink-0 ${
                          isFix ? 'text-amber-600' : isWorkerEnv ? 'text-emerald-700' : 'text-blue-800'
                        }`}
                        aria-hidden="true"
                      >
                        {isFix ? (
                          <Wrench className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <div>
                        <span
                          className={`font-semibold mr-1 ${
                            isFix
                              ? 'text-amber-800'
                              : isWorkerEnv
                              ? 'text-emerald-800'
                              : 'text-blue-900'
                          }`}
                        >
                          {isFix ? 'Corrigido:' : 'Actualizado:'}
                        </span>
                        <span>{item.text}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {requiresReload && (
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Ao clicar em <strong>Aceitar</strong>, a aplicação recarrega com a nova versão. Se
              estiver a preencher um formulário, escolha <strong>Agora não</strong> para concluir
              primeiro.
            </p>
          )}

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={updating}
              onClick={handleReject}
              className="h-9 px-4 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors disabled:opacity-50"
            >
              Agora não
            </button>
            <button
              type="button"
              disabled={updating}
              onClick={() => void handleAccept()}
              className={`h-9 px-4 rounded-xl text-xs font-semibold text-white ${primaryBtnClass} inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60`}
            >
              {updating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  A actualizar...
                </>
              ) : requiresReload ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  Aceitar
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Aceitar
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
