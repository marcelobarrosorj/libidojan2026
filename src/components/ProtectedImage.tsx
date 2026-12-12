import React, { useState, useEffect } from 'react';
import { Eye } from 'lucide-react';
import { User } from '../types';
import { SecurityWatermark } from './SecurityWatermark';

interface ProtectedImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  className?: string;
  style?: React.CSSProperties;
  src?: string;
  alt?: string;
  onClick?: React.MouseEventHandler<HTMLImageElement>;
  onError?: React.ReactEventHandler<HTMLImageElement>;
  currentUser?: User | null;
  fallbackSrc?: string;
  semMarca?: boolean;
  ajuste?: 'cover' | 'contain';
  revelarAoSegurar?: boolean;
}

export function ProtectedImage({
  currentUser,
  fallbackSrc = 'https://api.dicebear.com/7.x/avataaars/svg?seed=fallback',
  className,
  style,
  semMarca = false,
  ajuste = 'cover',
  revelarAoSegurar = false,
  src,
  ...props
}: ProtectedImageProps) {
  const [error, setError] = useState(false);
  const [revelada, setRevelada] = useState(false);

  useEffect(() => {
    setError(false);
    setRevelada(false);
  }, [src, revelarAoSegurar]);

  useEffect(() => {
    if (!revelarAoSegurar || !revelada) return;
    const ocultar = () => setRevelada(false);
    window.addEventListener('blur', ocultar);
    window.addEventListener('pointerup', ocultar);
    window.addEventListener('pointercancel', ocultar);
    window.addEventListener('touchend', ocultar);
    window.addEventListener('touchcancel', ocultar);
    document.addEventListener('visibilitychange', ocultar);
    return () => {
      window.removeEventListener('blur', ocultar);
      window.removeEventListener('pointerup', ocultar);
      window.removeEventListener('pointercancel', ocultar);
      window.removeEventListener('touchend', ocultar);
      window.removeEventListener('touchcancel', ocultar);
      document.removeEventListener('visibilitychange', ocultar);
    };
  }, [revelarAoSegurar, revelada]);

  const cls = String(className || '');
  const imgClassBase =
    ajuste === 'contain'
      ? (cls.includes('h-full')
          ? 'w-full h-full block object-contain mx-auto'
          : 'w-full h-auto max-h-[75vh] block object-contain mx-auto')
      : 'w-full h-full block object-cover';

  const blurClass = revelarAoSegurar
    ? (revelada ? 'blur-0 scale-100 transition-all duration-100' : 'blur-2xl scale-105 transition-all duration-200')
    : '';

  return (
    <div
      className={`relative overflow-hidden select-none ${revelarAoSegurar ? 'cursor-pointer' : ''} ${cls}`}
      style={style}
      data-sensivel={semMarca ? undefined : '1'}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={revelarAoSegurar ? (e) => { if (e.isPrimary) setRevelada(true); } : undefined}
      onPointerUp={revelarAoSegurar ? () => setRevelada(false) : undefined}
      onPointerLeave={revelarAoSegurar ? () => setRevelada(false) : undefined}
      onPointerCancel={revelarAoSegurar ? () => setRevelada(false) : undefined}
      onTouchStart={revelarAoSegurar ? (e) => { setRevelada(e.touches.length === 1); } : undefined}
      onTouchMove={revelarAoSegurar ? (e) => { if (e.touches.length > 1) setRevelada(false); } : undefined}
      onTouchEnd={revelarAoSegurar ? () => setRevelada(false) : undefined}
      onTouchCancel={revelarAoSegurar ? () => setRevelada(false) : undefined}
    >
      <img
        {...props}
        src={error ? fallbackSrc : src}
        onError={(e) => {
          setError(true);
          if (props.onError) props.onError(e);
        }}
        draggable={false}
        onDragStart={(e) => e.preventDefault()}
        onContextMenu={(e) => e.preventDefault()}
        className={`${imgClassBase} ${blurClass}`.trim()}
        style={{
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitUserDrag: 'none',
          WebkitTouchCallout: 'none',
        }}
      />
      {!semMarca && <SecurityWatermark currentUser={currentUser} local={true} />}
      {revelarAoSegurar && !revelada && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/25 pointer-events-none">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-black/75 border border-white/20 text-[11px] font-black uppercase tracking-wider text-white shadow-lg">
            <Eye size={13} className="text-[var(--libido-accent)]" />
            Segure para ver
          </span>
        </div>
      )}
    </div>
  );
}