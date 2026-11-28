// src/components/ProfileAvatar.jsx
import { Blobatar } from '@blobatar/react';

export default function ProfileAvatar({
  name,
  size = 36,
  shape = 'circle',
  className = '',
  title,
}) {
  const seed = String(name || 'clinitech-user').trim() || 'clinitech-user';
  const radiusClass = shape === 'rounded' ? 'rounded-2xl' : 'rounded-full';

  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden shrink-0 ring-1 ring-slate-200/90 bg-sky-50 ${radiusClass} ${className}`}
      style={{ width: size, height: size }}
      title={title}
    >
      <Blobatar
        name={seed}
        size={size}
        title={title || seed}
        className="block w-full h-full object-cover"
      />
    </span>
  );
}
