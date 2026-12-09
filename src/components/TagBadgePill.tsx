import React from 'react';

interface TagBadgePillProps {
  name: string;
  color?: string;
  onRemove?: () => void;
  compact?: boolean;
}

export const TagBadgePill: React.FC<TagBadgePillProps> = ({
  name,
  onRemove,
  compact = false,
}) => {
  return (
    <span
      className={`inline-flex items-center rounded-full bg-[#F7F7F6] text-[#18181B] ring-1 ring-[#18181B]/10 select-none ${
        compact ? 'gap-1.5 px-2.5 py-0.5 text-xs' : 'gap-2 px-3.5 py-1.5 text-xs'
      }`}
    >
      <span className="truncate">#{name}</span>

      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="text-xs text-[#71717A] hover:text-[#E11D48] ml-0.5 cursor-pointer"
          aria-label={`Remove tag ${name}`}
        >
          ✕
        </button>
      )}
    </span>
  );
};