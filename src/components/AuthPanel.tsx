import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  User as UserIcon,
} from 'lucide-react';
import {
  formatFirebaseAuthError,
  readRememberSessionPreference,
  refreshCurrentUserVerification,
  registerWithEmail,
  resendVerificationEmail,
  resetPasswordByEmail,
  signInWithEmail,
  signInWithGoogleWorkspace,
} from '../firebase';
import type { AppLanguage } from '../types';
import { deepConvertToAngolaPreAO90 } from '../utils/ptAngolaOrthography';

interface AuthCopy {
  tabSignIn: string;
  tabRegister: string;
  fullNameLabel: string;
  fullNamePlaceholder: string;
  emailLabel: string;
  emailPlaceholder: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  confirmPasswordLabel: string;
  confirmPasswordPlaceholder: string;
  signInBtn: string;
  signingInBtn: string;
  registerBtn: string;
  registeringBtn: string;
  rememberMeLabel: string;
  forgotPasswordLink: string;
  resetTitle: string;
  resetSubtitle: string;
  resetBtn: string;
  sendingBtn: string;
  resetSentMsg: string;
  backToSignIn: string;
  orContinueWith: string;
  googleBtn: string;
  anyEmailHint: string;
  errMissingName: string;
  errInvalidEmail: string;
  errShortPassword: string;
  errPasswordMismatch: string;
  verifyTitle: string;
  verifySubtitle: string;
  verifySpamHint: string;
  verifyConfirmBtn: string;
  verifyCheckingBtn: string;
  verifyResendBtn: string;
  verifyResendCooldown: string;
  verifyResentSuccess: string;
  verifyStillPending: string;
  verifySignOutBtn: string;
}

const AUTH_COPY_BASE: Record<Exclude<AppLanguage, 'pt-ao'>, AuthCopy> = {
  pt: {
    tabSignIn: 'Entrar',
    tabRegister: 'Criar Conta',
    fullNameLabel: 'Nome completo',
    fullNamePlaceholder: 'Ex.: Ana Paula Mendes',
    emailLabel: 'Endereço de e-mail',
    emailPlaceholder: 'nome@empresa.ao ou qualquer e-mail',
    passwordLabel: 'Palavra-passe',
    passwordPlaceholder: 'Mínimo 6 caracteres',
    confirmPasswordLabel: 'Confirmar palavra-passe',
    confirmPasswordPlaceholder: 'Repita a palavra-passe',
    signInBtn: 'Entrar com E-mail',
    signingInBtn: 'A autenticar...',
    registerBtn: 'Criar Conta',
    registeringBtn: 'A criar conta...',
    rememberMeLabel: 'Manter sessão iniciada',
    forgotPasswordLink: 'Esqueceu a palavra-passe?',
    resetTitle: 'Recuperar Palavra-passe',
    resetSubtitle: 'Indique o seu e-mail para receber o link de redefinição da palavra-passe.',
    resetBtn: 'Enviar link de recuperação',
    sendingBtn: 'A enviar...',
    resetSentMsg: 'Link de recuperação enviado! Verifique a sua caixa de entrada e pasta de spam.',
    backToSignIn: 'Voltar ao início de sessão',
    orContinueWith: 'ou continuar com',
    googleBtn: 'Entrar com Google',
    anyEmailHint: 'Aceita qualquer e-mail (corporativo, Outlook, Gmail, Yahoo, iCloud).',
    errMissingName: 'Por favor, indique o seu nome completo.',
    errInvalidEmail: 'Por favor, introduza um endereço de e-mail válido.',
    errShortPassword: 'A palavra-passe deve ter pelo menos 6 caracteres.',
    errPasswordMismatch: 'As palavras-passe não coincidem.',
    verifyTitle: 'Confirme o seu endereço de e-mail',
    verifySubtitle: 'Enviámos um link de confirmação para o e-mail abaixo. Abra a mensagem e clique no link para ativar o seu acesso com segurança.',
    verifySpamHint: 'Não encontrou o e-mail? Verifique a pasta de Spam ou Lixo Eletrónico.',
    verifyConfirmBtn: 'Já confirmei o meu e-mail',
    verifyCheckingBtn: 'A verificar...',
    verifyResendBtn: 'Reenviar e-mail de confirmação',
    verifyResendCooldown: 'Reenviar novamente em',
    verifyResentSuccess: 'Novo e-mail de confirmação enviado com sucesso.',
    verifyStillPending: 'Ainda não detetámos a confirmação. Clique no link enviado para o seu e-mail e tente novamente.',
    verifySignOutBtn: 'Sair / Usar outro e-mail',
  },
  en: {
    tabSignIn: 'Sign In',
    tabRegister: 'Create Account',
    fullNameLabel: 'Full name',
    fullNamePlaceholder: 'e.g. Ana Paula Mendes',
    emailLabel: 'Email address',
    emailPlaceholder: 'name@company.com or any email',
    passwordLabel: 'Password',
    passwordPlaceholder: 'At least 6 characters',
    confirmPasswordLabel: 'Confirm password',
    confirmPasswordPlaceholder: 'Repeat your password',
    signInBtn: 'Sign in with Email',
    signingInBtn: 'Signing in...',
    registerBtn: 'Create Account',
    registeringBtn: 'Creating account...',
    rememberMeLabel: 'Keep me signed in',
    forgotPasswordLink: 'Forgot password?',
    resetTitle: 'Reset Password',
    resetSubtitle: 'Enter your email address to receive a password reset link.',
    resetBtn: 'Send reset link',
    sendingBtn: 'Sending...',
    resetSentMsg: 'Reset link sent! Check your inbox and spam folder.',
    backToSignIn: 'Back to sign in',
    orContinueWith: 'or continue with',
    googleBtn: 'Sign in with Google',
    anyEmailHint: 'Works with any email provider (corporate, Outlook, Gmail, Yahoo, iCloud).',
    errMissingName: 'Please enter your full name.',
    errInvalidEmail: 'Please enter a valid email address.',
    errShortPassword: 'Password must be at least 6 characters long.',
    errPasswordMismatch: 'Passwords do not match.',
    verifyTitle: 'Confirm your email address',
    verifySubtitle: 'We sent a verification link to the email below. Open the email and click the link to activate your workspace securely.',
    verifySpamHint: 'Cannot find it? Please check your Spam or Junk folder.',
    verifyConfirmBtn: 'I have confirmed my email',
    verifyCheckingBtn: 'Checking...',
    verifyResendBtn: 'Resend confirmation email',
    verifyResendCooldown: 'Resend again in',
    verifyResentSuccess: 'A new confirmation email has been sent.',
    verifyStillPending: 'Email confirmation not detected yet. Click the link in your inbox and try again.',
    verifySignOutBtn: 'Sign out / Use another email',
  },
  fr: {
    tabSignIn: 'Connexion',
    tabRegister: 'Créer un compte',
    fullNameLabel: 'Nom complet',
    fullNamePlaceholder: 'Ex. : Ana Paula Mendes',
    emailLabel: 'Adresse e-mail',
    emailPlaceholder: 'nom@entreprise.com ou tout e-mail',
    passwordLabel: 'Mot de passe',
    passwordPlaceholder: 'Minimum 6 caractères',
    confirmPasswordLabel: 'Confirmer le mot de passe',
    confirmPasswordPlaceholder: 'Répétez le mot de passe',
    signInBtn: 'Se connecter par e-mail',
    signingInBtn: 'Connexion en cours...',
    registerBtn: 'Créer un compte',
    registeringBtn: 'Création du compte...',
    rememberMeLabel: 'Rester connecté',
    forgotPasswordLink: 'Mot de passe oublié ?',
    resetTitle: 'Réinitialiser le mot de passe',
    resetSubtitle: 'Saisissez votre e-mail pour recevoir un lien de réinitialisation.',
    resetBtn: 'Envoyer le lien',
    sendingBtn: 'Envoi...',
    resetSentMsg: 'Lien envoyé ! Vérifiez votre boîte de réception et vos spams.',
    backToSignIn: 'Retour à la connexion',
    orContinueWith: 'ou continuer avec',
    googleBtn: 'Se connecter avec Google',
    anyEmailHint: 'Compatible avec tout e-mail (professionnel, Outlook, Gmail, Yahoo, iCloud).',
    errMissingName: 'Veuillez indiquer votre nom complet.',
    errInvalidEmail: 'Veuillez saisir une adresse e-mail valide.',
    errShortPassword: 'Le mot de passe doit contenir au moins 6 caractères.',
    errPasswordMismatch: 'Les mots de passe ne correspondent pas.',
    verifyTitle: 'Confirmez votre adresse e-mail',
    verifySubtitle: 'Nous avons envoyé un lien de confirmation à l’adresse ci-dessous. Cliquez sur ce lien pour activer votre accès.',
    verifySpamHint: 'Introuvable ? Vérifiez votre dossier Spam ou Courrier indésirable.',
    verifyConfirmBtn: 'J’ai confirmé mon e-mail',
    verifyCheckingBtn: 'Vérification...',
    verifyResendBtn: 'Renvoyer l’e-mail de confirmation',
    verifyResendCooldown: 'Renvoyer dans',
    verifyResentSuccess: 'Un nouvel e-mail de confirmation a été envoyé.',
    verifyStillPending: 'Confirmation non encore détectée. Cliquez sur le lien reçu par e-mail puis réessayez.',
    verifySignOutBtn: 'Déconnexion / Autre e-mail',
  },
  es: {
    tabSignIn: 'Iniciar sesión',
    tabRegister: 'Crear cuenta',
    fullNameLabel: 'Nombre completo',
    fullNamePlaceholder: 'Ej.: Ana Paula Mendes',
    emailLabel: 'Correo electrónico',
    emailPlaceholder: 'nombre@empresa.com o cualquier correo',
    passwordLabel: 'Contraseña',
    passwordPlaceholder: 'Mínimo 6 caracteres',
    confirmPasswordLabel: 'Confirmar contraseña',
    confirmPasswordPlaceholder: 'Repita la contraseña',
    signInBtn: 'Entrar con Correo',
    signingInBtn: 'Autenticando...',
    registerBtn: 'Crear cuenta',
    registeringBtn: 'Creando cuenta...',
    rememberMeLabel: 'Mantener sesión iniciada',
    forgotPasswordLink: '¿Olvidó su contraseña?',
    resetTitle: 'Restablecer contraseña',
    resetSubtitle: 'Indique su correo electrónico para recibir un enlace de restablecimiento.',
    resetBtn: 'Enviar enlace de recuperación',
    sendingBtn: 'Enviando...',
    resetSentMsg: '¡Enlace enviado! Revise su bandeja de entrada y carpeta de spam.',
    backToSignIn: 'Volver al inicio de sesión',
    orContinueWith: 'o continuar con',
    googleBtn: 'Iniciar sesión con Google',
    anyEmailHint: 'Acepta cualquier correo (corporativo, Outlook, Gmail, Yahoo, iCloud).',
    errMissingName: 'Por favor, indique su nombre completo.',
    errInvalidEmail: 'Por favor, introduzca un correo electrónico válido.',
    errShortPassword: 'La contraseña debe tener al menos 6 caracteres.',
    errPasswordMismatch: 'Las contraseñas no coinciden.',
    verifyTitle: 'Confirme su correo electrónico',
    verifySubtitle: 'Enviamos un enlace de verificación al correo indicado abajo. Ábralo y haga clic en el enlace para activar su acceso.',
    verifySpamHint: '¿No lo encuentra? Revise la carpeta de Spam o Correo no deseado.',
    verifyConfirmBtn: 'Ya confirmé mi correo',
    verifyCheckingBtn: 'Verificando...',
    verifyResendBtn: 'Reenviar correo de confirmación',
    verifyResendCooldown: 'Reenviar de nuevo en',
    verifyResentSuccess: 'Se ha enviado un nuevo correo de confirmación.',
    verifyStillPending: 'Aún no detectamos la confirmación. Haga clic en el enlace del correo e inténtelo nuevamente.',
    verifySignOutBtn: 'Salir / Usar otro correo',
  },
};

const AUTH_COPY: Record<AppLanguage, AuthCopy> = {
  'pt-ao': deepConvertToAngolaPreAO90(AUTH_COPY_BASE.pt),
  ...AUTH_COPY_BASE,
};

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.615 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.64 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

interface AuthPanelProps {
  language: AppLanguage;
  defaultMode?: 'signin' | 'register';
  dividerBgClass?: string;
}

export const AuthPanel: React.FC<AuthPanelProps> = ({
  language,
  defaultMode = 'signin',
  dividerBgClass = 'bg-white',
}) => {
  const copy = AUTH_COPY[language] || AUTH_COPY.pt;
  const inviteParams = React.useMemo(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const inviteOwner = sp.get('invite') || '';
      const invitedEmail = (sp.get('email') || '').trim().toLowerCase();
      return {
        isInvite: Boolean(inviteOwner),
        invitedEmail: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invitedEmail) ? invitedEmail : '',
      };
    } catch {
      return { isInvite: false, invitedEmail: '' };
    }
  }, []);
  const [mode, setMode] = useState<'signin' | 'register' | 'reset'>(defaultMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(inviteParams.invitedEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState<boolean>(readRememberSessionPreference);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [resetCooldown, setResetCooldown] = useState(0);

  React.useEffect(() => {
    if (resetCooldown <= 0) return;
    const t = window.setInterval(() => {
      setResetCooldown((c) => (c > 1 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [resetCooldown]);

  const switchMode = (next: 'signin' | 'register' | 'reset') => {
    setMode(next);
    setError(null);
    setInfoMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(copy.errInvalidEmail);
      return;
    }

    if (mode === 'reset') {
      if (resetCooldown > 0) return;
      setSubmitting(true);
      try {
        await resetPasswordByEmail(trimmedEmail);
        setInfoMsg(copy.resetSentMsg);
        setResetCooldown(45);
      } catch (err) {
        setError(formatFirebaseAuthError(err, language));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setError(copy.errShortPassword);
      return;
    }

    if (mode === 'register') {
      if (!fullName.trim()) {
        setError(copy.errMissingName);
        return;
      }
      if (password !== confirmPassword) {
        setError(copy.errPasswordMismatch);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        await registerWithEmail(fullName, trimmedEmail, password, rememberMe);
      } else {
        await signInWithEmail(trimmedEmail, password, rememberMe);
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err, language));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleSubmitting(true);
    setError(null);
    setInfoMsg(null);
    try {
      await signInWithGoogleWorkspace(rememberMe);
    } catch (err) {
      setError(formatFirebaseAuthError(err, language));
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const busy = submitting || googleSubmitting;

  if (mode === 'reset') {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => switchMode('signin')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {copy.backToSignIn}
        </button>

        <div>
          <h3 className="text-lg font-bold text-slate-900">{copy.resetTitle}</h3>
          <p className="text-xs text-slate-500 mt-1">{copy.resetSubtitle}</p>
        </div>

        {error && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}
        {infoMsg && (
          <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            <span>{infoMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {copy.emailLabel}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={copy.emailPlaceholder}
                className="w-full pl-9 pr-3 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || resetCooldown > 0}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg shadow-sm transition-colors disabled:opacity-50"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {submitting
              ? copy.sendingBtn
              : resetCooldown > 0
                ? `${copy.resetBtn} (${resetCooldown}s)`
                : copy.resetBtn}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Mode Switcher Tabs */}
      <div className="grid grid-cols-2 p-1 bg-slate-100 border border-slate-200/80 rounded-lg">
        <button
          type="button"
          onClick={() => switchMode('signin')}
          className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
            mode === 'signin'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {copy.tabSignIn}
        </button>
        <button
          type="button"
          onClick={() => switchMode('register')}
          className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
            mode === 'register'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {copy.tabRegister}
        </button>
      </div>

      {inviteParams.isInvite && (
        <div className="p-2.5 text-xs text-blue-950 bg-blue-50 border border-blue-200 rounded-lg leading-relaxed">
          <strong>Convite de Equipa Lexylabora:</strong> inicie sessão com a sua conta Google ou crie
          uma conta com o e-mail convidado. Caso tenha recebido uma{' '}
          <strong>senha provisória</strong>, será solicitada no passo seguinte para activar o seu
          acesso.
        </div>
      )}

      {error && (
        <div className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg leading-relaxed">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-2.5">
        {mode === 'register' && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {copy.fullNameLabel}
            </label>
            <div className="relative">
              <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoComplete="name"
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={copy.fullNamePlaceholder}
                className="w-full pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
              />
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {copy.emailLabel}
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="email"
              autoComplete="email"
              required
              maxLength={120}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={copy.emailPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
            />
          </div>
          {mode === 'register' && (
            <p className="text-[11px] text-slate-500 mt-1">{copy.anyEmailHint}</p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-semibold text-slate-700">
              {copy.passwordLabel}
            </label>
            {mode === 'signin' && (
              <button
                type="button"
                onClick={() => switchMode('reset')}
                className="text-xs font-semibold text-blue-900 hover:text-blue-700 hover:underline"
              >
                {copy.forgotPasswordLink}
              </button>
            )}
          </div>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={copy.passwordPlaceholder}
              className="w-full pl-9 pr-10 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mode === 'register' && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {copy.confirmPasswordLabel}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={copy.confirmPasswordPlaceholder}
                className="w-full pl-9 pr-10 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? 'Ocultar confirmação de palavra-passe' : 'Mostrar confirmação de palavra-passe'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        )}

        <label className="flex items-center gap-2 text-xs text-slate-700 select-none cursor-pointer pt-0.5">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 text-blue-900 focus:ring-blue-900/20"
          />
          <span className="font-medium">{copy.rememberMeLabel}</span>
        </label>

        <button
          type="submit"
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg shadow-xs transition-colors disabled:opacity-50"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          {mode === 'register'
            ? submitting
              ? copy.registeringBtn
              : copy.registerBtn
            : submitting
              ? copy.signingInBtn
              : copy.signInBtn}
        </button>
      </form>

      {/* Divider */}
      <div className="relative py-0.5">
        <div className="absolute inset-0 flex items-center" aria-hidden="true">
          <div className="w-full border-t border-slate-200" />
        </div>
        <div className="relative flex justify-center">
          <span
            className={`${dividerBgClass} px-3 text-[11px] font-medium text-slate-400 uppercase tracking-wider`}
          >
            {copy.orContinueWith}
          </span>
        </div>
      </div>

      {/* Google Sign-In */}
      <button
        type="button"
        disabled={busy}
        onClick={handleGoogleSignIn}
        className="w-full inline-flex items-center justify-center gap-3 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shadow-xs transition-colors disabled:opacity-50"
      >
        {googleSubmitting ? (
          <Loader2 className="w-4 h-4 animate-spin text-blue-900" />
        ) : (
          <GoogleIcon />
        )}
        {googleSubmitting ? copy.signingInBtn : copy.googleBtn}
      </button>
    </div>
  );
};

interface EmailVerificationGateProps {
  user: User;
  language: AppLanguage;
  onVerified: (user: User) => void;
  onSignOut: () => Promise<void>;
}

export const EmailVerificationGate: React.FC<EmailVerificationGateProps> = ({
  user,
  language,
  onVerified,
  onSignOut,
}) => {
  const copy = AUTH_COPY[language] || AUTH_COPY.pt;
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [feedback, setFeedback] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  // Auto-check verification when returning to the tab after clicking email link
  useEffect(() => {
    const checkOnFocus = async () => {
      try {
        const res = await refreshCurrentUserVerification();
        if (res.verified && res.user) {
          onVerified(res.user);
        }
      } catch {
        // Ignore transient background reload error
      }
    };
    window.addEventListener('focus', checkOnFocus);
    return () => window.removeEventListener('focus', checkOnFocus);
  }, [onVerified]);

  const handleCheckVerification = async () => {
    setChecking(true);
    setFeedback(null);
    try {
      const res = await refreshCurrentUserVerification();
      if (res.verified && res.user) {
        onVerified(res.user);
      } else {
        setFeedback({ type: 'error', text: copy.verifyStillPending });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: formatFirebaseAuthError(err, language) });
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setResending(true);
    setFeedback(null);
    try {
      await resendVerificationEmail(user);
      setCooldown(60);
      setFeedback({ type: 'info', text: copy.verifyResentSuccess });
    } catch (err) {
      setFeedback({ type: 'error', text: formatFirebaseAuthError(err, language) });
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-start justify-center pt-8 sm:pt-14 pb-10 px-4 sm:px-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xs p-6 sm:p-7 space-y-5">
        <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-900">
          <Mail className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-slate-900">{copy.verifyTitle}</h2>
          <p className="text-sm text-slate-600 leading-relaxed">{copy.verifySubtitle}</p>
        </div>

        <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold text-slate-900 break-all">
          {user.email}
        </div>

        <p className="text-xs text-slate-500">{copy.verifySpamHint}</p>

        {feedback && (
          <div
            className={`p-3 text-xs rounded-lg border leading-relaxed ${
              feedback.type === 'info'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={checking}
            onClick={handleCheckVerification}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg shadow-sm transition-colors disabled:opacity-50"
          >
            {checking ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            {checking ? copy.verifyCheckingBtn : copy.verifyConfirmBtn}
          </button>

          <button
            type="button"
            disabled={resending || cooldown > 0}
            onClick={handleResend}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-50"
          >
            {resending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            {cooldown > 0
              ? `${copy.verifyResendCooldown} ${cooldown}s`
              : copy.verifyResendBtn}
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            {copy.verifySignOutBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
