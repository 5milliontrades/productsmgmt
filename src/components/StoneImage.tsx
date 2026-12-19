import React, { useState } from 'react';

interface StoneImageProps {
  src?: string;
  alt: string;
  className?: string;
  code?: string;
  lazy?: boolean;
}

export const StoneImage: React.FC<StoneImageProps> = ({
  src,
  alt,
  className = '',
  code,
  lazy = true,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F2F0EB] via-[#E8E4DC] to-[#DCD6CB] text-[#6F6C66] p-4 select-none ${className}`}
      >
        <svg className="w-10 h-10 text-[#B08D57]/70 mb-2" viewBox="0 0 48 48" fill="none">
          <rect x="6" y="8" width="36" height="32" rx="2" stroke="currentColor" strokeWidth="1.5" />
          <path d="M6 26 C16 20, 24 30, 42 22" stroke="currentColor" strokeWidth="1.4" />
          <path d="M6 33 C18 35, 28 28, 42 32" stroke="currentColor" strokeWidth="1" opacity="0.6" />
        </svg>
        {code && <span className="font-mono text-[11px] tracking-wider text-[#52525B]">{code}</span>}
        <span className="text-xs text-center mt-1 line-clamp-2 max-w-[180px]">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={lazy ? 'lazy' : 'eager'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
