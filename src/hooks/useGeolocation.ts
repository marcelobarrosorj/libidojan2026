import { useEffect, useState } from 'react';
import { EstadoLocalizacao, validarLeituraGps } from '../services/estadoLocalizacao';

/** GPS estrito: so leitura <=500m e <=90s vira coordenada. */
export function useGeolocation() {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [estado, setEstado] = useState<EstadoLocalizacao | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setError('Geolocalizacao nao suportada neste dispositivo.');
      return;
    }
    let ultimaCapturaAceita = 0;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const validacao = validarLeituraGps(
          {
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            precisaoM: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 99999,
            capturedAt: Number(pos.timestamp) || 0,
          },
          ultimaCapturaAceita
        );
        if (validacao.ok === false) {
          setError(
            validacao.motivo === 'precisao-insuficiente'
              ? 'GPS sem precisao suficiente (limite 500m).'
              : 'Leitura de localizacao antiga descartada.'
          );
          return;
        }
        ultimaCapturaAceita = validacao.estado.capturedAt || 0;
        setEstado(validacao.estado);
        setCoords({ lat: validacao.estado.lat as number, lng: validacao.estado.lon as number });
        setError(null);
      },
      (err) => setError(err.message),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  return { coords, estado, error };
}
