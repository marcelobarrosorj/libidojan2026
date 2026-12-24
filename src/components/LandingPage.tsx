import { useState } from 'react';
import { Logo } from './Logo';
import { ChevronDown, Lock, EyeOff, Shield, CheckCircle2, Instagram } from 'lucide-react';

export function LandingPage({ onLoginClick, onRegisterClick, onPartnersClick }: { onLoginClick: () => void, onRegisterClick: () => void, onPartnersClick?: () => void }) {
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const faqs = [
    {
      q: "Quem pode utilizar o Libido?",
      a: "Somente pessoas com 18 anos ou mais. Perfis pertencentes ou atribuídos a menores de idade serão removidos."
    },
    {
      q: "O Libido é um site de acompanhantes?",
      a: "Não. O Libido é uma plataforma de conexões e interação entre adultos. Não permitimos a oferta, solicitação ou intermediação de serviços sexuais pagos."
    },
    {
      q: "Preciso mostrar todas as minhas informações?",
      a: "Não. Compartilhe apenas as informações necessárias para utilizar a plataforma e aquilo que se sentir confortável em tornar visível no perfil."
    },
    {
      q: "Como o Libido trata meus dados pessoais?",
      a: "O tratamento de dados pessoais é orientado por nossa Política de Privacidade e pelo compromisso com a LGPD. Nela você poderá entender quais informações são utilizadas, suas finalidades e como exercer seus direitos."
    },
    {
      q: "Quais direitos tenho sobre meus dados?",
      a: "A LGPD prevê direitos relacionados aos dados pessoais, incluindo solicitações de acesso, correção e eliminação em situações previstas na legislação. Consulte a Política de Privacidade para conhecer os canais e procedimentos disponíveis."
    },
    {
      q: "Posso denunciar outro perfil?",
      a: "Sim. Comportamentos suspeitos, abusivos ou contrários às Regras da Comunidade podem ser denunciados dentro da plataforma."
    },
    {
      q: "O Libido é gratuito?",
      a: "Sim. No primeiro cadastro, você ganha 36 horas grátis de Libido Premium. Depois, pode continuar com a Diária 24h por R$ 9,90 ou o Plano Mensal de 30 dias por R$ 49,90, pagos via Pix, sem fidelidade e sem cobrança automática."
    }
  ];

  return (
    <div className="min-h-screen bg-[var(--libido-bg)] text-[var(--libido-text)] font-sans overflow-x-hidden selection:bg-[var(--libido-accent)] selection:text-black">
      {/* Age Bar */}
      <div className="bg-[var(--libido-surface-2)] border-b border-[var(--libido-border)]/50 text-center py-3 px-4 relative z-50">
        <p className="text-xs md:text-sm font-bold text-[var(--libido-muted)]">
          🔞 Uso exclusivo para maiores de 18 anos.
        </p>
        <p className="text-[10px] md:text-xs text-[var(--libido-muted)] opacity-70 mt-1 max-w-2xl mx-auto">
          <span className="text-[#d1d5db]">Ao continuar, você confirma que tem 18 anos ou mais e concorda com nossos Termos de Uso, Política de Privacidade e Regras da Comunidade.</span>
        </p>
      </div>

      {/* Hero Section */}
      <section className="relative pt-12 pb-16 px-6 flex flex-col items-center justify-center text-center overflow-hidden">
        <a
          href="https://www.instagram.com/libidoapp"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Siga @libidoapp no Instagram"
          title="@libidoapp no Instagram"
          className="absolute top-4 right-4 z-50 inline-flex items-center justify-center w-10 h-10 rounded-full border border-[var(--libido-border)] bg-[var(--libido-surface)]/80 text-[var(--libido-muted)] hover:text-[#f1c27d] hover:border-[#f1c27d]/60 transition-colors"
        >
          <Instagram size={18} />
        </a>
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-[var(--libido-accent)]/5 rounded-full blur-[120px] pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-[var(--libido-border)] to-transparent"></div>
        
        <div className="mb-8"><Logo size="lg" /></div>

        <h1 className="text-4xl md:text-6xl lg:text-7xl font-fraunces font-medium leading-[1.1] mb-6 max-w-4xl mx-auto">
          <span className="font-semibold">Explore seus desejos.</span><br/>
          O clube mais exclusivo e seguro para casais, solteiros e solteiras.<br/>
          <span className="text-[var(--libido-muted)]">Privacidade e segurança levados a sério.</span>
        </h1>
        {/* LANDING-21 */}
        <p className="text-base md:text-2xl font-black uppercase tracking-wide text-[var(--libido-accent)] mb-2" style={{ textShadow: '0 0 8px var(--libido-accent), 0 0 28px var(--libido-accent)' }}>
          <button type="button" onClick={onRegisterClick} className="bg-[#d86b3f] hover:bg-[#e87b4f] text-black px-6 py-3 rounded-xl font-black shadow-[0_0_15px_rgba(216,107,63,0.4)] inline-block uppercase tracking-wider mt-2 mb-1 relative z-50 cursor-pointer transition-all active:scale-95">CRIAR CONTA GRATUITA</button>
        </p>
        <p className="text-[10px] md:text-xs font-bold uppercase tracking-widest text-[var(--libido-muted)] mb-8">
          <span className="text-[#9ca3af] font-medium text-[11px]">36 horas grátis no primeiro cadastro. Sem cartão, sem fidelidade.</span>
        </p>
      <p className="text-xs md:text-sm text-[var(--libido-muted)] mb-8">
        Dados protegidos · Denúncia em 1 toque
      </p>
        
        <p className="text-sm md:text-lg text-[var(--libido-muted)] mb-8 max-w-2xl mx-auto leading-relaxed">
          Um espaço para maiores de 18 anos que desejam conhecer pessoas, conversar e explorar novas possibilidades com liberdade, respeito e discrição.<br/><br/>
          Você escolhe o que mostrar, com quem conversar e até onde deseja ir.
        </p>

        <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto z-10">
          <button 
            onClick={onRegisterClick}
            className="bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] font-bold py-4 px-10 rounded-[16px] text-sm tracking-wide transition-all shadow-[0_4px_20px_rgba(216,107,63,0.15)] hover:shadow-[0_4px_25px_rgba(216,107,63,0.25)] hover:scale-[1.01] active:scale-[0.99]"
          >
            Criar conta gratuita
          </button>
          <button 
            onClick={onLoginClick}
            className="bg-[var(--libido-surface-2)] text-[var(--libido-text)] border border-[var(--libido-border)] font-bold py-4 px-10 rounded-[16px] text-sm tracking-wide transition-all hover:bg-[var(--libido-surface)]"
          >
            Fazer login
          </button>
        </div>
      </section>

      {/* Pilares */}
      <section className="py-12 px-6 bg-[var(--libido-bg)] relative">
        <div className="max-w-6xl mx-auto grid md:grid-cols-3 gap-8">
          <div className="bg-[var(--libido-surface-2)] border border-[var(--libido-border)] p-8 rounded-[24px] hover:border-[var(--libido-accent)]/30 transition-colors">
            <div className="w-12 h-12 bg-white/5 rounded-full flex items-center justify-center mb-6">
              <EyeOff size={24} className="text-[var(--libido-accent)]" />
            </div>
            <h3 className="text-lg font-bold mb-3">Controle total</h3>
            <p className="text-sm text-[var(--libido-muted)] leading-relaxed">
              Oculte seu rosto no feed público, restrinja o acesso às suas fotos sensíveis com PIN de segurança e revele apenas para quem você escolher.
            </p>
          </div>
          <div className="bg-[var(--libido-surface-2)] border border-[var(--libido-border)] p-8 rounded-[24px] hover:border-[var(--libido-accent)]/30 transition-colors">
            <div className="w-12 h-12 bg-white/5 rounded-full flex items-center justify-center mb-6">
              <Shield size={24} className="text-[var(--libido-accent)]" />
            </div>
            <h3 className="text-lg font-bold mb-3">Segurança em foco</h3>
            <p className="text-sm text-[var(--libido-muted)] leading-relaxed">
              Marca d'água invisível com rastreabilidade ativa para prevenir vazamentos e ambiente bloqueado contra capturas de tela.
            </p>
          </div>
          <div className="bg-[var(--libido-surface-2)] border border-[var(--libido-border)] p-8 rounded-[24px] hover:border-[var(--libido-accent)]/30 transition-colors">
            <div className="w-12 h-12 bg-white/5 rounded-full flex items-center justify-center mb-6">
              <Lock size={24} className="text-[var(--libido-accent)]" />
            </div>
            <h3 className="text-lg font-bold mb-3">Falso Fim</h3>
            <p className="text-sm text-[var(--libido-muted)] leading-relaxed">
              Acesso protegido por PIN e tela de pânico "Modo Ghost" ativada instantaneamente, garantindo a sua discrição em qualquer lugar.
            </p>
          </div>
        </div>
      </section>

      {/* Premium Banner */}
      <section className="py-12 px-6 relative flex justify-center">
        <div className="max-w-4xl w-full bg-[var(--libido-surface-2)] border border-[var(--libido-accent)]/20 p-6 md:p-10 rounded-[32px] text-center relative overflow-hidden shadow-2xl">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-[var(--libido-accent)] to-transparent"></div>
          
          <p className="text-base md:text-xl font-black uppercase tracking-wide text-[var(--libido-accent)] mb-4" style={{ textShadow: '0 0 8px var(--libido-accent), 0 0 24px var(--libido-accent)' }}>
            Escolha pagar por dia ou pelo mês inteiro
          </p>
          <h2 className="text-3xl md:text-4xl font-fraunces font-medium mb-4">Mais possibilidades.<br/>A mesma discrição.</h2>
          <p className="text-sm text-[var(--libido-muted)] mb-8">
            Tenha acesso à experiência Premium do Libido via PIX, sem fidelidade e sem cobrança automática.
          </p>

          <div id="premium-section" className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8 text-left mx-auto w-full max-w-2xl">
            <button type="button" onClick={onRegisterClick} className="bg-[var(--libido-bg)] border border-[var(--libido-border)] rounded-2xl p-6 flex flex-col text-left cursor-pointer">
              <h3 className="text-lg font-bold text-[var(--libido-text)] mb-1 text-center">Diária 24h</h3>
              <p className="text-xs text-[var(--libido-muted)] text-center mb-3">Pague só pelo dia que usar</p>
              <div className="text-4xl font-fraunces font-medium text-[var(--libido-accent)] mb-2 text-center">R$ 9,90</div>
              <p className="text-xs text-[var(--libido-muted)] text-center pb-4 border-b border-[var(--libido-border)]">24 horas completas via Pix</p>
              <ul className="mt-4 space-y-3 text-xs text-[var(--libido-muted)]">
                <li className="flex items-center gap-2"><CheckCircle2 size={14} className="text-[var(--libido-gold)]" /> Radar exclusivo</li>
                <li className="flex items-center gap-2"><CheckCircle2 size={14} className="text-[var(--libido-gold)]" /> Grupos privados</li>
                <li className="flex items-center gap-2"><CheckCircle2 size={14} className="text-[var(--libido-gold)]" /> Conteúdo sem paywall</li>
              </ul>
            </button>

            <button type="button" onClick={onRegisterClick} className="bg-[var(--libido-bg)] border-2 border-[var(--libido-accent)]/60 rounded-2xl p-6 flex flex-col relative text-left cursor-pointer">
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-[var(--libido-accent)] text-black text-[10px] font-black uppercase tracking-wider">
                Mais vantajoso
              </span>
              <h3 className="text-lg font-bold text-[var(--libido-text)] mb-1 text-center">Plano Mensal</h3>
              <p className="text-xs text-[var(--libido-muted)] text-center mb-3">Acesso livre por 30 dias</p>
              <div className="text-4xl font-fraunces font-medium text-[var(--libido-accent)] mb-2 text-center">R$ 49,90</div>
              <p className="text-xs text-[var(--libido-muted)] text-center pb-4 border-b border-[var(--libido-border)]">30 dias completos via Pix</p>
              <ul className="mt-4 space-y-3 text-xs text-[var(--libido-muted)]">
                <li className="flex items-center gap-2"><CheckCircle2 size={14} className="text-[var(--libido-gold)]" /> Radar exclusivo</li>
                <li className="flex items-center gap-2"><CheckCircle2 size={14} className="text-[var(--libido-gold)]" /> Grupos privados</li>
                <li className="flex items-center gap-2"><CheckCircle2 size={14} className="text-[var(--libido-gold)]" /> Conteúdo sem paywall</li>
              </ul>
            </button>
          </div>

          <button type="button" onClick={onRegisterClick} className="bg-[var(--libido-bg)] border border-[var(--libido-accent)]/50 text-[var(--libido-text)] font-bold py-4 px-8 rounded-[16px] text-sm transition-all hover:bg-[var(--libido-surface)] inline-flex items-center gap-2">
            Começar com 36 horas grátis
          </button>

          <p className="text-[10px] text-[var(--libido-muted)] opacity-60 mt-6 max-w-sm mx-auto">
            O pagamento não altera seus limites, sua privacidade nem suas escolhas dentro da comunidade.
          </p>
        </div>
      </section>

      {/* Bloco de Confiança */}
      <section className="py-12 px-6 bg-[var(--libido-surface)] border-y border-[var(--libido-border)]/50 text-center">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-3xl font-fraunces font-medium mb-8">Entre porque ficou curioso.<br/>Permaneça porque se sente respeitado.</h2>
          <div className="flex flex-wrap justify-center gap-3">
            {[
              "Exclusivo para maiores de 18 anos",
              "Ferramentas de bloqueio e denúncia",
              "Moderação de comportamentos inadequados",
              "Controle sobre informações do perfil",
              "Compromisso com a LGPD",
              "Regras claras contra assédio e golpes",
              "Ambiente inclusivo e sem julgamentos"
            ].map((badge, i) => (
              <span key={i} className="px-4 py-2 rounded-full border border-[var(--libido-border)] bg-[var(--libido-bg)] text-xs text-[var(--libido-muted)]">
                {badge}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-12 px-6">
        <div className="max-w-3xl mx-auto">
          <h2 className="text-3xl font-fraunces font-medium mb-8 text-center">Perguntas Frequentes</h2>
          <div className="space-y-4">
            {faqs.map((faq, i) => (
              <div key={i} className="border border-[var(--libido-border)] rounded-[16px] bg-[var(--libido-surface-2)] overflow-hidden">
                <button 
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                  className="w-full flex items-center justify-between p-5 text-left font-bold text-sm text-[var(--libido-text)] transition-colors hover:bg-[var(--libido-surface)]"
                  aria-expanded={openFaq === i}
                >
                  {faq.q}
                  <ChevronDown size={16} className={`transition-transform ${openFaq === i ? 'rotate-180' : ''}`} />
                </button>
                {openFaq === i && (
                  <div className="p-5 pt-0 text-sm text-[var(--libido-muted)] leading-relaxed border-t border-[var(--libido-border)]/50 mt-1">
                    <div className="pt-4">{faq.a}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Chamada Final */}
      <section className="py-16 px-6 relative text-center overflow-hidden border-t border-[var(--libido-border)]/50">
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-[var(--libido-accent)]/5 rounded-t-[100%] blur-[100px] pointer-events-none"></div>
        <div className="max-w-2xl mx-auto relative z-10">
          <h2 className="text-4xl md:text-6xl font-fraunces font-medium mb-6 leading-tight">
            Seu desejo.<br/>Seu espaço.<br/>Suas escolhas.
          </h2>
          <p className="text-sm md:text-lg text-[var(--libido-muted)] mb-10 leading-relaxed">
            Descubra O clube mais exclusivo e seguro para casais, solteiros e solteiras. em um ambiente criado para valorizar privacidade, liberdade e respeito.
          </p>
          <button 
            onClick={onRegisterClick}
            className="w-full sm:w-auto bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] font-bold py-4 px-10 rounded-[16px] text-sm tracking-wide transition-all shadow-[0_4px_20px_rgba(216,107,63,0.15)] hover:shadow-[0_4px_25px_rgba(216,107,63,0.25)] hover:scale-[1.01] active:scale-[0.99] mx-auto"
          >
            Tenho 18 anos ou mais. Quero entrar.
          </button>
          <button 
            onClick={onLoginClick}
            className="w-full sm:w-auto bg-[var(--libido-surface-2)] text-[var(--libido-text)] border border-[var(--libido-border)] font-bold py-4 px-10 rounded-[16px] text-sm tracking-wide transition-all hover:bg-[var(--libido-surface)] mx-auto mt-4"
          >
            Já tenho conta - Fazer login
          </button>
          <p className="text-[10px] md:text-xs text-[var(--libido-muted)] opacity-60 mt-8 max-w-sm mx-auto leading-relaxed">
            Ao entrar, você declara ter pelo menos 18 anos e concorda com os Termos de Uso, a Política de Privacidade e as Regras da Comunidade.
          </p>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 px-6 border-t border-[var(--libido-border)] bg-[var(--libido-surface)] text-[var(--libido-muted)] text-xs">
        <div className="max-w-5xl mx-auto grid md:grid-cols-2 gap-12">
          <div>
            <div className="mb-4"><Logo size="md" /></div>
            <p className="mb-2">O clube mais exclusivo e seguro para casais, solteiros e solteiras. com privacidade, liberdade e respeito.</p>
            <p className="mb-2 font-bold text-[var(--libido-text)]">Uso exclusivo para maiores de 18 anos.</p>
            <p className="mb-6 opacity-70">O Libido não oferece, vende ou intermedeia serviços sexuais.</p>
            <p className="opacity-70 max-w-sm">Compromisso com a proteção de dados pessoais e com os princípios da LGPD.</p>
            <a
              href="https://www.instagram.com/libidoapp"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Siga @libidoapp no Instagram"
              className="mt-5 inline-flex items-center gap-2 text-[var(--libido-muted)] hover:text-[#f1c27d] transition-colors"
            >
              <Instagram size={18} />
              <span className="font-bold">@libidoapp</span>
            </a>
          </div>
          <div className="flex flex-col gap-3 md:items-end">
            <a href="/guia-liberal.html" className="hover:text-[var(--libido-text)] transition-colors">Guia liberal RJ/SP</a>
            <a href="/termos.html" className="hover:text-[var(--libido-text)] transition-colors">Termos de Uso</a>
            <a href="/privacidade.html" className="hover:text-[var(--libido-text)] transition-colors">Política de Privacidade</a>
            <a href="/seguranca.html" className="hover:text-[var(--libido-text)] transition-colors">Central de Segurança</a>
            <a href="/regras.html" className="hover:text-[var(--libido-text)] transition-colors">Regras da Comunidade</a>
            <a href="mailto:libidoapp@gmail.com" className="hover:text-[var(--libido-text)] transition-colors">Ajuda e suporte</a>
            <a href="mailto:libidoapp@gmail.com" className="hover:text-[var(--libido-text)] transition-colors">Contato</a>
            <button onClick={onPartnersClick} className="mt-2 text-[var(--libido-accent)] font-bold hover:text-[var(--libido-accent-hover)] transition-colors uppercase tracking-wider text-[10px]">Parceiros (B2B)</button>
            <a href="/excluir-conta.html" className="mt-4 opacity-50 hover:opacity-100 transition-opacity">Excluir minha conta</a>
          </div>
        </div>
        <div className="max-w-5xl mx-auto mt-12 pt-6 border-t border-[var(--libido-border)]/30 text-center opacity-50">
          &copy; {new Date().getFullYear()} Libido. Todos os direitos reservados.
        </div>
      </footer>
    </div>
  );
}



