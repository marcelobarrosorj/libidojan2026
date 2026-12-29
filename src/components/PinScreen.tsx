import React, { useState, useRef, useEffect } from 'react';
import { Shield, Lock } from 'lucide-react';
import { PinRecovery } from './PinRecovery';
import { supabase } from '../services/supabase';

interface PinScreenProps {
  userId: string;
  mode: 'create' | 'verify';
  onSuccess: () => void;
  onLogout?: () => Promise<void> | void;
}

export function PinScreen({ userId, mode, onSuccess, onLogout }: PinScreenProps) {
  const [recuperar, setRecuperar] = useState(false);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [saindo, setSaindo] = useState(false);
  void userId;
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [pin, setPin] = useState(['', '', '', '']);
  const [confirmPin, setConfirmPin] = useState(['', '', '', '']);
  const [error, setError] = useState('');
  const inputRefs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];
  const confirmRefs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];

  useEffect(() => {
    setTimeout(() => inputRefs[0].current?.focus(), 300);
  }, []);

  useEffect(() => {
    if (step === 'confirm') {
      setTimeout(() => confirmRefs[0].current?.focus(), 100);
    }
  }, [step]);

  const handleDigit = (index: number, value: string, isConfirm: boolean) => {
    if (!/^\d*$/.test(value)) return;
    const digit = value.slice(-1);

    if (isConfirm) {
      const newPin = [...confirmPin];
      newPin[index] = digit;
      setConfirmPin(newPin);
      setError('');

      if (digit && index < 3) {
        confirmRefs[index + 1].current?.focus();
      }

      if (digit && index === 3) {
        const fullConfirm = newPin.join('');
        const fullPin = pin.join('');

        if (mode === 'create') {
          if (fullConfirm === fullPin) {
            savePin(fullPin);
          } else {
            setError('Os PINs não coincidem. Tente novamente.');
            setConfirmPin(['', '', '', '']);
            setTimeout(() => confirmRefs[0].current?.focus(), 300);
          }
        } else {
          verifyPin(fullConfirm);
        }
      }
    } else {
      const newPin = [...pin];
      newPin[index] = digit;
      setPin(newPin);
      setError('');

      if (digit && index < 3) {
        inputRefs[index + 1].current?.focus();
      }

      if (digit && index === 3) {
        if (mode === 'create') {
          setTimeout(() => setStep('confirm'), 200);
        } else {
          verifyPin(newPin.join(''));
        }
      }
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent, isConfirm: boolean) => {
    if (e.key === 'Backspace') {
      const currentPin = isConfirm ? confirmPin : pin;
      const setter = isConfirm ? setConfirmPin : setPin;
      const refs = isConfirm ? confirmRefs : inputRefs;

      if (currentPin[index] === '' && index > 0) {
        refs[index - 1].current?.focus();
        const newPin = [...currentPin];
        newPin[index - 1] = '';
        setter(newPin);
      } else {
        const newPin = [...currentPin];
        newPin[index] = '';
        setter(newPin);
      }
    }
  };

  const savePin = async (pinCode: string) => {
    try {
      const { error: dbError } = await (supabase as any).rpc('definir_pin', { p_pin: pinCode });

      if (dbError) throw dbError;
      onSuccess();
    } catch (err: any) {
      setError('Erro ao salvar PIN: ' + err.message);
    }
  };

  const verifyPin = async (pinCode: string) => {
    try {
      const { data, error: dbError } = await (supabase as any).rpc('verificar_pin', { p_pin: pinCode });

      if (dbError) throw dbError;

      if (data && (data as any)?.ok === true) {
        onSuccess();
      } else if ((data as any)?.erro === 'bloqueado') {
        const ate = (data as any)?.ate ? new Date((data as any).ate) : null;
        const min = ate ? Math.max(1, Math.ceil((ate.getTime() - Date.now()) / 60000)) : 15;
        setError(`Muitas tentativas. Tente novamente em ${min} min.`);
        setPin(['', '', '', '']);
        setTimeout(() => inputRefs[0].current?.focus(), 300);
      } else {
        setError('PIN incorreto. Tente novamente.');
        setPin(['', '', '', '']);
        setTimeout(() => inputRefs[0].current?.focus(), 300);
      }
    } catch (err: any) {
      setError('Erro ao verificar: ' + err.message);
    }
  };

  const sairTrocarConta = async () => {
    if (!onLogout || saindo) return;
    setSaindo(true);
    setError('');
    setPin(['', '', '', '']);
    setConfirmPin(['', '', '', '']);
    try {
      await onLogout();
    } catch (err: any) {
      setError('Não foi possível sair agora. Tente novamente.');
      setConfirmarSaida(false);
      setSaindo(false);
    }
  };

  const renderPinBoxes = (values: string[], refs: React.RefObject<HTMLInputElement | null>[], isConfirm: boolean) => (
    <div className="flex gap-4 justify-center">
      {values.map((digit, idx) => (
        <input
          key={idx}
          ref={refs[idx]}
          type="tel"
          inputMode="numeric"
          aria-label={`Dígito ${idx + 1} do PIN`}
          maxLength={1}
          value={digit}
          onChange={e => handleDigit(idx, e.target.value, isConfirm)}
          onKeyDown={e => handleKeyDown(idx, e, isConfirm)}
          className={`w-16 h-20 text-center text-3xl font-black bg-[var(--libido-surface-2)] border-2 rounded-2xl focus:outline-none transition-all text-[var(--libido-text)] caret-transparent ${
            digit ? 'border-[var(--libido-accent)] shadow-[0_0_15px_rgba(255,179,0,0.15)]' : 'border-[var(--libido-border)] focus:border-[var(--libido-accent)]/50'
          }`}
          style={{ WebkitTextSecurity: 'disc' } as any}
        />
      ))}
    </div>
  );

  const isCreateMode = mode === 'create';
  if (recuperar) {
    return <PinRecovery onDone={() => { setRecuperar(false); onSuccess(); }} onCancel={() => setRecuperar(false)} />;
  }

  const title = isCreateMode
    ? (step === 'enter' ? 'Crie seu PIN' : 'Confirme o PIN')
    : 'Digite seu PIN';
  const subtitle = isCreateMode
    ? (step === 'enter' ? 'Escolha 4 dígitos para proteger sua conta' : 'Digite novamente para confirmar')
    : 'Insira seu PIN de 4 dígitos para acessar';

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6 bg-[var(--libido-bg)] text-[var(--libido-text)] min-h-screen">
      <div className="w-full max-w-xs flex flex-col items-center gap-6">
        <div className="w-20 h-20 bg-[var(--libido-accent)]/10 rounded-[1.8rem] flex items-center justify-center border border-[var(--libido-accent)]/20 shadow-[0_0_30px_rgba(255,179,0,0.1)] mb-2">
          {isCreateMode ? <Shield size={36} className="text-[var(--libido-accent)]" /> : <Lock size={36} className="text-[var(--libido-accent)]" />}
        </div>

        <div className="text-center">
          <h1 className="text-2xl font-fraunces font-medium uppercase tracking-wider italic font-fraunces font-medium">{title}</h1>
          <p className="text-xs text-[var(--libido-muted)] opacity-60 mt-2 font-semibold">{subtitle}</p>
        </div>

        {step === 'enter' && renderPinBoxes(pin, inputRefs, false)}
        {step === 'confirm' && renderPinBoxes(confirmPin, confirmRefs, true)}

        {error && (
          <p className="text-red-400 text-[10px] font-black uppercase tracking-wider bg-red-500/10 py-3 px-4 rounded-2xl border border-red-500/20 text-center w-full">{error}</p>
        )}

                {!isCreateMode && (
          <button onClick={() => setRecuperar(true)} className="text-[10px] text-[var(--libido-muted)] opacity-50 hover:text-[var(--libido-text)] font-bold uppercase tracking-widest">
            Esqueci meu PIN
          </button>
        )}
{step === 'confirm' && isCreateMode && (
          <button
            onClick={() => { setStep('enter'); setPin(['', '', '', '']); setConfirmPin(['', '', '', '']); }}
            className="text-[10px] text-[var(--libido-muted)] opacity-50 hover:text-[var(--libido-text)] font-bold uppercase tracking-widest"
          >
            Voltar e redefinir
          </button>
        )}

        {onLogout && !confirmarSaida && (
          <button
            type="button"
            onClick={() => setConfirmarSaida(true)}
            className="text-[10px] text-[var(--libido-muted)] opacity-50 hover:text-[var(--libido-text)] font-bold uppercase tracking-widest"
          >
            Sair / trocar de conta
          </button>
        )}

        {onLogout && confirmarSaida && (
          <div className="w-full rounded-2xl border border-[var(--libido-border)] bg-[var(--libido-surface-2)] p-4 text-center space-y-3">
            <p className="text-xs text-[var(--libido-muted)] font-semibold leading-relaxed">
              Sair desta conta neste aparelho? Seus dados continuam salvos e você poderá entrar com outra conta.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={saindo}
                onClick={() => setConfirmarSaida(false)}
                className="flex-1 py-3 bg-white/5 border border-[var(--libido-border)] rounded-xl text-[9px] font-black text-[var(--libido-text)] uppercase tracking-widest disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saindo}
                onClick={sairTrocarConta}
                className="flex-1 py-3 bg-[var(--libido-accent)] rounded-xl text-[9px] font-black text-black uppercase tracking-widest disabled:opacity-50"
              >
                {saindo ? 'Saindo…' : 'Sair'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
