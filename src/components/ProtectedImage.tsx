import React, { useState, useEffect } from 'react';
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
}

export function ProtectedImage({
  currentUser,
  fallbackSrc = 'https://api.dicebear.com/7.x/avataaars/svg?seed=fallback',
  className,
  style,
  semMarca = false,
  ajuste = 'cover',
  src,
  ...props
}: ProtectedImageProps) {
  const [error, setError] = useState(false);

  useEffect(() => {
    setError(false);
  }, [src]);

  const cls = String(className || '');
  const imgClass =
    ajuste === 'contain'
      ? (cls.includes('h-full')
          ? 'w-full h-full block object-contain mx-auto'
          : 'w-full h-auto max-h-[75vh] block object-contain mx-auto')
      : 'w-full h-full block object-cover';

  return (
    <div
      className={`relative overflow-hidden select-none ${cls}`}
      style={style}
      data-sensivel={semMarca ? undefined : '1'}
      onContextMenu={(e) => e.preventDefault()}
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
        className={imgClass}
        style={{
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitUserDrag: 'none',
          WebkitTouchCallout: 'none',
        }}
      />
      {!semMarca && <SecurityWatermark currentUser={currentUser} local={true} />}
    </div>
  );
}