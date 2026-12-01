import React from 'react';
import { Plus, Receipt } from 'lucide-react';

interface FloatingActionButtonProps {
  onClick: () => void;
  label?: string;
  variant?: 'reading' | 'bill';
}

export const FloatingActionButton: React.FC<FloatingActionButtonProps> = ({
  onClick,
  label = 'Anotar lectura',
  variant = 'reading',
}) => {
  const isBill = variant === 'bill';

  return (
    <button
      onClick={onClick}
      aria-label={label}
      className={`fixed bottom-20 right-4 md:bottom-8 md:right-8 z-40 h-14 px-5 rounded-2xl text-white font-bold text-sm shadow-lg active:scale-95 flex items-center justify-center gap-2 transition-all duration-200 ${
        isBill
          ? 'bg-emerald-600 hover:bg-emerald-500 hover:shadow-emerald-500/25'
          : 'bg-sky-500 hover:bg-sky-400 hover:shadow-sky-500/25'
      }`}
    >
      {isBill ? (
        <Receipt size={20} strokeWidth={2.5} />
      ) : (
        <Plus size={22} strokeWidth={2.8} />
      )}
      <span>{label}</span>
    </button>
  );
};
