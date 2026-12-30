import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../services/supabase';
import {
  EstadoLocalizacao,
  estadoLocalizacaoIp,
  estadoLocalizacaoSalvo,
  posicaoFresca,
  rotuloEstadoLocalizacao,
  validarLeituraGps,
} from '../services/estadoLocalizacao';

export interface MinhaLocalizacao {
  estado: EstadoLocalizacao | null;
  fresco: boolean;
  rotulo: string;
  status: string;
  forcando: boolean;
  forcarGps: () => void;
}

/**
 * Fonte unica da minha posicao no Radar.
 * - Salvo aparece de imediato, rotulado provisorio, sem distancia.
 * - So GPS <=500m e <=90s vira posicao atual/distancia.
 * - IP apenas sugere cidade provisoria; nunca substitui ponto nem bloqueia GPS.
 * - Erro/grosso/antigo nao apaga o salvo nem o promove a atual.
 */
export function useMinhaLocalizacao(userId?: string, currentUser?: any): MinhaLocalizacao {
  const [estado, setEstado] = useState<EstadoLocalizacao | null>(() =>
    estadoLocalizacaoSalvo(currentUser)
  );
  const [status, setStatus] = useState('atualizando');
  const [forcando, setForcando] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  const estadoRef = useRef(estado);
  const ultimaCapturaAceitaRef = useRef(0);
  const ativoRef = useRef(true);

  useEffect(() => {
    estadoRef.current = estado;
  }, [estado]);

  const aceitarLeitura = useCallback(
    (lat: number, lon: number, precisaoM: number, capturedAt: number, endereco?: any): boolean => {
      const validacao = validarLeituraGps(
        { lat, lon, precisaoM, capturedAt },
        ultimaCapturaAceitaRef.current
      );
      if (validacao.ok === false) {
        setStatus(validacao.motivo === 'precisao-insuficiente' ? 'precisao-insuficiente' : 'leitura-antiga-descartada');
        return false;
      }
      ultimaCapturaAceitaRef.current = capturedAt;
      setEstado({
        ...validacao.estado,
        city: String(endereco?.city || estadoRef.current?.city || ''),
        neighborhood: String(endereco?.neighborhood || ''),
        state: String(endereco?.state || estadoRef.current?.state || ''),
      });
      setStatus('atualizada');
      setAgora(Date.now());
      return true;
    },
    []
  );

  const forcarGps = useCallback(() => {
    setForcando(true);
    setStatus('atualizando');
    // Acorda tambem o GPS global (gravacao cidade/banco).
    window.dispatchEvent(new Event('libido:atualizar-localizacao'));
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('sem-suporte');
      setForcando(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!ativoRef.current) return;
        aceitarLeitura(
          pos.coords.latitude,
          pos.coords.longitude,
          Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 99999,
          Number(pos.timestamp) || Date.now()
        );
        setForcando(false);
      },
      (erro) => {
        if (!ativoRef.current) return;
        setStatus(erro.code === 1 ? 'permissao-negada' : erro.code === 3 ? 'gps-timeout' : 'gps-indisponivel');
        setForcando(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  }, [aceitarLeitura]);

  // Perfil pode carregar depois da montagem: salvo entra como provisorio,
  // nunca sobre GPS fresco.
  useEffect(() => {
    const salvo = estadoLocalizacaoSalvo(currentUser);
    if (salvo && !posicaoFresca(estadoRef.current)) setEstado(salvo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.lat, currentUser?.lon, currentUser?.city, currentUser?.neighborhood]);

  useEffect(() => {
    ativoRef.current = true;
    // Salvo provisório imediato (perfil ja carregado ou banco).
    const salvoPerfil = estadoLocalizacaoSalvo(currentUser);
    if (salvoPerfil && !posicaoFresca(estadoRef.current)) setEstado(salvoPerfil);
    if (userId && !salvoPerfil) {
      void supabase
        .from('users')
        .select('lat, lon, city, neighborhood, state, location_captured_at, last_location_at')
        .eq('user_id', userId)
        .maybeSingle()
        .then(({ data }: any) => {
          if (!ativoRef.current || posicaoFresca(estadoRef.current)) return;
          const salvo = estadoLocalizacaoSalvo(data);
          if (salvo) setEstado(salvo);
        });
    }

    const aoGps = (e: Event) => {
      const d: any = (e as CustomEvent).detail || {};
      aceitarLeitura(
        Number(d.lat),
        Number(d.lon),
        Number(d.precisaoM ?? d.precisao),
        Number(d.capturedAt),
        d
      );
    };
    const aoStatus = (e: Event) => {
      const d: any = (e as CustomEvent).detail || {};
      if (d.status) setStatus(String(d.status));
      // IP nao sobrescreve ponto salvo/GPS e nao bloqueia: so vira rotulo
      // quando ainda nao existe nenhum estado.
      if (d.status === 'ip-provisorio' && !estadoRef.current) {
        const ip = estadoLocalizacaoIp({ city: d.cidadeIp || d.city, state: d.state });
        if (ip) setEstado(ip);
      }
    };
    window.addEventListener('libido:gps', aoGps);
    window.addEventListener('libido:localizacao-status', aoStatus);

    let watchId: number | null = null;
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (!ativoRef.current) return;
          aceitarLeitura(
            pos.coords.latitude,
            pos.coords.longitude,
            Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 99999,
            Number(pos.timestamp) || Date.now()
          );
        },
        (erro) => {
          if (!ativoRef.current) return;
          setStatus(erro.code === 1 ? 'permissao-negada' : erro.code === 3 ? 'gps-timeout' : 'gps-indisponivel');
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
      );
    }

    window.dispatchEvent(new Event('libido:atualizar-localizacao'));
    const relogio = window.setInterval(() => setAgora(Date.now()), 30000);
    return () => {
      ativoRef.current = false;
      window.clearInterval(relogio);
      window.removeEventListener('libido:gps', aoGps);
      window.removeEventListener('libido:localizacao-status', aoStatus);
      if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
    };
    // currentUser muda de identidade a cada profileUpdated; o salvo so
    // interessa na montagem/troca de usuario, nunca sobre GPS fresco.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, aceitarLeitura]);

  const fresco = posicaoFresca(estado, agora);
  return {
    estado,
    fresco,
    rotulo: rotuloEstadoLocalizacao(estado, agora),
    status,
    forcando,
    forcarGps,
  };
}
