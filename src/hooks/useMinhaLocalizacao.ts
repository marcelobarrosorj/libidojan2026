import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../services/supabase';
import { obterUltimoStatusLocalizacao } from '../services/gpsGlobal';
import { registrarEventoDiagnosticoRadar } from '../services/diagnosticoRadar';
import {
  EstadoLocalizacao,
  estadoLocalizacaoIp,
  estadoLocalizacaoSalvo,
  estadoSeguroRadar,
  posicaoFresca,
  verificarInvariantesLocalizacao,
  rotuloEstadoLocalizacao,
  validarLeituraGps,
} from '../services/estadoLocalizacao';

export interface MinhaLocalizacao {
  estado: EstadoLocalizacao | null;
  fresco: boolean;
  rotulo: string;
  diagnostico: string;
  status: string;
}

/**
 * Radar sem botao: gpsGlobal e o unico dono de watch/getCurrentPosition.
 * Abrir Radar, voltar ao primeiro plano, focar, pageshow e voltar online
 * disparam aquisicao automatica. Ponto validado chega por libido:gps antes
 * de geocode/RPC; salvo/IP continuam provisorios e sem distancia.
 */
export function useMinhaLocalizacao(userId?: string, currentUser?: any): MinhaLocalizacao {
  const [estado, setEstado] = useState<EstadoLocalizacao | null>(() => estadoLocalizacaoSalvo(currentUser));
  const [detalhe, setDetalhe] = useState<any>(() => obterUltimoStatusLocalizacao());
  const [agora, setAgora] = useState(() => Date.now());
  const estadoRef = useRef(estado);
  const ultimaCapturaAceitaRef = useRef(0);
  const ativoRef = useRef(true);
  useEffect(() => { estadoRef.current = estado; }, [estado]);

  const aceitarLeitura = useCallback((lat:number, lon:number, precisaoM:number, capturedAt:number, endereco?:any) => {
    const v = validarLeituraGps({lat,lon,precisaoM,capturedAt}, ultimaCapturaAceitaRef.current);
    if (!v.ok) {
      setDetalhe({status:v.motivo==='precisao-insuficiente'?'precisao-insuficiente':'leitura-antiga-descartada',precisao:Math.round(precisaoM),erroCodigo:v.motivo});
      return false;
    }
    ultimaCapturaAceitaRef.current = capturedAt;
    setEstado({...v.estado,
      city:String(endereco?.city || (estadoRef.current?.fonte==='gps'?estadoRef.current.city:'') || ''),
      neighborhood:String(endereco?.neighborhood || ''),
      state:String(endereco?.state || (estadoRef.current?.fonte==='gps'?estadoRef.current.state:'') || '')});
    setDetalhe({status:'atualizada',precisao:Math.round(precisaoM),capturedAt});
    setAgora(Date.now());
    return true;
  },[]);

  useEffect(() => {
    const salvo = estadoLocalizacaoSalvo(currentUser);
    if (salvo && !posicaoFresca(estadoRef.current)) setEstado(salvo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[currentUser?.lat,currentUser?.lon,currentUser?.city,currentUser?.neighborhood]);

  useEffect(() => {
    ativoRef.current = true;
    const salvoPerfil = estadoLocalizacaoSalvo(currentUser);
    if (salvoPerfil && !posicaoFresca(estadoRef.current)) setEstado(salvoPerfil);
    if (userId && !salvoPerfil) {
      void supabase.from('users')
        .select('lat, lon, city, neighborhood, state, location_captured_at, last_location_at')
        .eq('user_id',userId).maybeSingle()
        .then(({data}:any)=>{ if(ativoRef.current && !posicaoFresca(estadoRef.current)){ const s=estadoLocalizacaoSalvo(data); if(s)setEstado(s);} });
    }
    const aoGps=(e:Event)=>{const d:any=(e as CustomEvent).detail||{}; aceitarLeitura(Number(d.lat),Number(d.lon),Number(d.precisaoM??d.precisao),Number(d.capturedAt),d);};
    const aoStatus=(e:Event)=>{
      const d:any=(e as CustomEvent).detail||{}; setDetalhe(d);
      if(d.status==='ip-provisorio' && !estadoRef.current){const ip=estadoLocalizacaoIp({city:d.cidadeIp||d.city,state:d.state}); if(ip)setEstado(ip);}
    };
    const solicitarAutomatico=()=>window.dispatchEvent(new Event('libido:atualizar-localizacao'));
    const aoVisivel=()=>{ if(document.visibilityState==='visible') solicitarAutomatico(); };
    window.addEventListener('libido:gps',aoGps);
    window.addEventListener('libido:localizacao-status',aoStatus);
    document.addEventListener('visibilitychange',aoVisivel);
    window.addEventListener('focus',solicitarAutomatico);
    window.addEventListener('pageshow',solicitarAutomatico);
    window.addEventListener('online',solicitarAutomatico);
    solicitarAutomatico();
    const relogio=window.setInterval(()=>setAgora(Date.now()),15000);
    return ()=>{ativoRef.current=false;window.clearInterval(relogio);
      window.removeEventListener('libido:gps',aoGps);
      window.removeEventListener('libido:localizacao-status',aoStatus);
      document.removeEventListener('visibilitychange',aoVisivel);
      window.removeEventListener('focus',solicitarAutomatico);
      window.removeEventListener('pageshow',solicitarAutomatico);
      window.removeEventListener('online',solicitarAutomatico);};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[userId,aceitarLeitura]);

  const estadoSeguro=estadoSeguroRadar(estado,agora);
  const violacoes=verificarInvariantesLocalizacao(estado,agora);
  useEffect(()=>{
    if(violacoes.length) registrarEventoDiagnosticoRadar({status:'invariante-rebaixada',fonte:estado?.fonte,precisaoM:estado?.precisaoM,capturedAt:estado?.capturedAt,violacoes});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[violacoes.join('|'),estado?.capturedAt]);
  const fresco=posicaoFresca(estadoSeguro,agora);
  const status=String(detalhe?.status||'atualizando');
  const precisao=Number(detalhe?.precisao??detalhe?.precisaoM);
  const diagnostico=fresco?'':status==='permissao-negada'
    ?'Permissão de localização negada neste aparelho; libere nas configurações do site/app. Busca automática continua.'
    :status==='precisao-insuficiente'
      ?`GPS impreciso${Number.isFinite(precisao)?` (±${Math.round(precisao)} m)`:''}; buscando automaticamente uma leitura de até 500 m.`
      :status==='gps-timeout'?'GPS demorou a responder; tentando automaticamente de novo.'
      :status==='leitura-antiga-descartada'?'Aparelho entregou posição antiga; descartada e buscando leitura atual automaticamente.'
      :status==='erro-gravacao'?'GPS confirmado na tela, mas gravação da cidade falhou; tentando automaticamente.'
      :'Buscando GPS automaticamente…';
  return {estado:estadoSeguro,fresco,rotulo:rotuloEstadoLocalizacao(estadoSeguro,agora),diagnostico,status};
}
