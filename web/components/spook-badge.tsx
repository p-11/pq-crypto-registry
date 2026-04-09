import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const SPOOK_LEVELS = ['clean', 'sus', 'cooked'] as const;
type SpookLevel = (typeof SPOOK_LEVELS)[number];

const spookColors: Record<SpookLevel, string> = {
  clean:
    'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300',
  sus: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300',
  cooked:
    'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300'
};

const spookEmoji: Record<SpookLevel, string> = {
  clean: '',
  sus: '',
  cooked: ''
};

interface SpookBadgeProps {
  level: string;
  showLabel?: boolean;
}

export function SpookBadge({ level, showLabel = true }: SpookBadgeProps) {
  const safeLevel = SPOOK_LEVELS.includes(level as SpookLevel)
    ? (level as SpookLevel)
    : null;
  return (
    <Badge
      variant='outline'
      className={cn(
        'border-transparent text-xs',
        safeLevel && spookColors[safeLevel]
      )}
    >
      {safeLevel ? spookEmoji[safeLevel] : ''}{' '}
      {showLabel ? `Backdoor: ${level}` : level}
    </Badge>
  );
}
