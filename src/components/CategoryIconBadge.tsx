import React from 'react';

interface CategoryIconBadgeProps {
  iconValue?: string;
  color?: string;
  label?: string;
  rank?: number;
  size?: 'sm' | 'md';
}

export const CategoryIconBadge: React.FC<CategoryIconBadgeProps> = ({
  iconValue,
  label = 'Category',
  rank,
  size = 'md',
}) => {
  const isImage =
    typeof iconValue === 'string' &&
    (iconValue.startsWith('data:image/') ||
      iconValue.startsWith('http://') ||
      iconValue.startsWith('https://') ||
      iconValue.startsWith('/'));

  const boxSizeClass =
    size === 'sm' ? 'h-9 w-9 rounded-2xl' : 'h-11 w-11 rounded-2xl';
  const emojiSizeClass = size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <div
      className={`relative ${boxSizeClass} bg-[#F7F7F6] border border-[#18181B]/8 flex items-center justify-center shrink-0 select-none`}
    >
      <div className="h-full w-full rounded-[inherit] overflow-hidden flex items-center justify-center">
        {isImage ? (
          <img
            src={iconValue}
            alt={label}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className={`${emojiSizeClass} leading-none`}>
            {iconValue && iconValue.trim() ? iconValue : '•'}
          </span>
        )}
      </div>

      {typeof rank === 'number' && rank > 0 && (
        <span className="absolute -bottom-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-[#18181B] text-white text-[9px] leading-none flex items-center justify-center ring-2 ring-white tabular-nums">
          {rank}
        </span>
      )}
    </div>
  );
};