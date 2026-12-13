import { useEffect, useRef, useState } from 'react';
import { Shield } from 'lucide-react';

interface CivicImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function CivicImage({ src, alt, className = 'w-full h-64 object-cover', fallbackTitle }: CivicImageProps) {
  const [failed, setFailed] = useState(false);
  const prevSrc = useRef(src);

  useEffect(() => {
    if (prevSrc.current !== src) {
      prevSrc.current = src;
      setFailed(false);
    }
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 p-6 text-center`}
        role="img"
        aria-label={alt}
      >
        <Shield className="w-7 h-7 mb-2 text-slate-400 dark:text-slate-500" />
        <p className="text-xs font-medium max-w-xs">{fallbackTitle || alt}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
