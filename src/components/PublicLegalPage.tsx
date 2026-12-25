import React from 'react';
import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react';
import { LEXLABORA_LOGO_URL } from '../utils/notificationEngine';

interface PublicLegalPageProps {
  page: 'privacy' | 'terms';
}

export const PublicLegalPage: React.FC<PublicLegalPageProps> = ({ page }) => {
  const isPrivacy = page === 'privacy';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl overflow-hidden bg-white p-0.5 flex items-center justify-center shrink-0">
              <img
                src={LEXLABORA_LOGO_URL}
                alt="Lexylabora"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <span className="font-bold text-base block leading-tight">Lexylabora</span>
              <span className="text-xs text-slate-400">
                Gestão de Compliance Laboral · Conforme Legislação Laboral Vigente
              </span>
            </div>
          </a>
          <a
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar à aplicação
          </a>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-10">
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 sm:p-10 space-y-6">
          <div className="flex items-start gap-3.5 border-b border-slate-200 pb-6">
            <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-900 shrink-0">
              {isPrivacy ? <ShieldCheck className="w-6 h-6" /> : <FileText className="w-6 h-6" />}
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                {isPrivacy ? 'Política de Privacidade' : 'Termos de Serviço'}
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                Lexylabora · Multimetas, Lda · Última actualização: 2026
              </p>
            </div>
          </div>

          {isPrivacy ? (
            <div className="space-y-5 text-sm text-slate-700 leading-relaxed">
              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">1. Finalidade e Âmbito</h2>
                <p>
                  O <strong>Lexylabora</strong> é uma plataforma corporativa de gestão de Recursos
                  Humanos, processos disciplinares, advertências escritas, emissão de documentos
                  oficiais de RH, cálculo de fecho de contas e conformidade com a Legislação Laboral
                  Vigente. Esta Política de Privacidade descreve como recolhemos, utilizamos,
                  armazenamos e protegemos os dados tratados na aplicação.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">2. Dados Recolhidos</h2>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    <strong>Dados de conta e autenticação:</strong> nome, endereço de e-mail e
                    identificador único de utilizador fornecidos durante o registo por e-mail e
                    palavra-passe ou através de autenticação Google.
                  </li>
                  <li>
                    <strong>Dados laborais e corporativos inseridos pelo utilizador:</strong>{' '}
                    informações da empresa, equipa de instrutores, dados dos trabalhadores,
                    documentos de RH, advertências escritas, processos disciplinares, fechos de
                    contas e acompanhamentos geridos no espaço de trabalho privado de cada
                    organização.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  3. Sistema Offline Inteligente e Privacidade Documental
                </h2>
                <p>
                  O Sistema Offline do Lexylabora opera prioritariamente em arquitectura local e
                  privada, lendo textos, ficheiros (PDF, DOCX, XLSX, TXT), ditados por voz e a
                  biblioteca de Legislação da organização sem envio silencioso de documentos para
                  APIs externas. A pesquisa contextual opcional na internet e a utilização de
                  serviços externos ocorrem apenas mediante configuração explícita do utilizador.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  4. Utilização das Integrações Google (Opcional)
                </h2>
                <p>
                  Caso o utilizador autorize explicitamente integrações opcionais com o Google
                  Workspace, a aplicação utiliza apenas os acessos estritamente solicitados:
                </p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>
                    <strong>Gmail (envio de mensagens):</strong> utilizado exclusivamente para
                    enviar notificações disciplinares, documentos de RH, convites de assinatura ou
                    convites de equipa iniciados directamente pelo utilizador. Não lemos a caixa de
                    entrada do utilizador.
                  </li>
                  <li>
                    <strong>Google Drive (ficheiros criados pela app):</strong> utilizado
                    exclusivamente para guardar PDFs ou documentos gerados pelo próprio utilizador
                    no seu Google Drive.
                  </li>
                </ul>
                <p>
                  Os tokens de acesso Google são mantidos apenas em memória durante a sessão activa
                  e nunca são partilhados com terceiros nem utilizados para fins publicitários.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  5. Segurança e Isolamento dos Dados
                </h2>
                <p>
                  Todos os registos são armazenados em base de dados encriptada com controlo de
                  acesso rigoroso por organização (regras de segurança verificadas por identidade
                  autenticada e verificação de e-mail). Apenas o administrador do espaço de trabalho
                  e os instrutores por ele convidados e activos podem aceder aos dados da respectiva
                  empresa.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  6. Direitos do Titular e Contacto
                </h2>
                <p>
                  Os utilizadores podem solicitar a consulta, rectificação ou eliminação da sua
                  conta e dos respectivos dados a qualquer momento através do e-mail de suporte:{' '}
                  <a
                    href="mailto:edsonferreira.ao@gmail.com"
                    className="text-blue-900 font-medium hover:underline"
                  >
                    edsonferreira.ao@gmail.com
                  </a>
                  .
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-5 text-sm text-slate-700 leading-relaxed">
              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">1. Aceitação dos Termos</h2>
                <p>
                  Ao criar conta ou utilizar o <strong>Lexylabora</strong>, concorda com os presentes
                  Termos de Serviço e compromete-se a utilizar a plataforma em conformidade com a
                  legislação laboral e de protecção de dados aplicável.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">
                  2. Responsabilidade sobre os Dados e Decisões Jurídicas
                </h2>
                <p>
                  O Lexylabora disponibiliza ferramentas de gestão de RH, controlo de prazos, cálculo
                  de fecho de contas e apoio à redacção de peças disciplinares e documentos oficiais
                  alinhados com a Legislação Laboral Vigente. Cada entidade empregadora e instrutor
                  é responsável pela veracidade dos dados introduzidos e pela revisão jurídica final
                  dos documentos emitidos.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">3. Segurança de Acesso</h2>
                <p>
                  O utilizador compromete-se a manter a confidencialidade das suas credenciais de
                  acesso e a gerir adequadamente as permissões dos instrutores convidados para o seu
                  espaço de trabalho.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-slate-900">4. Suporte</h2>
                <p>
                  Para dúvidas técnicas ou questões relacionadas com estes termos, contacte{' '}
                  <a
                    href="mailto:edsonferreira.ao@gmail.com"
                    className="text-blue-900 font-medium hover:underline"
                  >
                    edsonferreira.ao@gmail.com
                  </a>
                  .
                </p>
              </section>
            </div>
          )}

          <div className="pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <span>© {new Date().getFullYear()} Lexylabora · Multimetas, Lda</span>
            <div className="flex items-center gap-4">
              <a
                href="/privacy"
                className={isPrivacy ? 'font-semibold text-blue-900' : 'hover:text-slate-900'}
              >
                Política de Privacidade
              </a>
              <a
                href="/terms"
                className={!isPrivacy ? 'font-semibold text-blue-900' : 'hover:text-slate-900'}
              >
                Termos de Serviço
              </a>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
