import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

// The store app's way back out of a pushed screen.
export default function BackButton({ onClick, className, label = 'Back' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        'flex h-11 w-11 shrink-0 select-none items-center justify-center rounded-full text-primary transition active:scale-95 active:bg-secondary',
        className
      )}
    >
      <ChevronLeft className="h-6 w-6" />
    </button>
  );
}