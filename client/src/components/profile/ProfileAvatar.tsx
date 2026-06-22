import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

type ProfileAvatarProps = {
  src?: string;
  name?: string;
  className?: string;
  fallbackClassName?: string;
  alt?: string;
};

function getInitials(name?: string) {
  if (!name?.trim()) return 'U';
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map(part => part.charAt(0).toUpperCase()).join('');
}

export function ProfileAvatar({ src, name, className, fallbackClassName, alt }: ProfileAvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [src]);

  return (
    <div className={cn('relative overflow-hidden rounded-full bg-muted', className)}>
      {src && !imageFailed ? (
        <img
          src={src}
          alt={alt || name || 'Profile photo'}
          className="h-full w-full object-cover"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <div className={cn('flex h-full w-full items-center justify-center bg-primary/10 font-semibold text-primary', fallbackClassName)}>
          {getInitials(name)}
        </div>
      )}
    </div>
  );
}
