import {
  BookOpenText,
  Books,
  FilmStrip,
  FolderSimple,
  GameController,
  Notebook,
  Sparkle,
  Television,
  Ticket,
  VinylRecord,
  type IconWeight,
} from '@phosphor-icons/react';

interface CategoryIconProps {
  slug?: string | null;
  icon?: string;
  weight?: IconWeight;
  className?: string;
}

export function CategoryIcon({
  slug,
  icon,
  weight = 'duotone',
  className = 'h-4 w-4',
}: CategoryIconProps) {
  const key = slug ?? icon ?? '';
  switch (key) {
    case 'movie':
    case 'film':
      return <FilmStrip weight={weight} className={className} />;
    case 'tv':
    case 'clapperboard':
      return <Television weight={weight} className={className} />;
    case 'anime':
      return <Sparkle weight={weight} className={className} />;
    case 'comic':
    case 'book-open':
      return <BookOpenText weight={weight} className={className} />;
    case 'book':
      return <Books weight={weight} className={className} />;
    case 'music':
    case 'disc-3':
      return <VinylRecord weight={weight} className={className} />;
    case 'game':
    case 'gamepad-2':
      return <GameController weight={weight} className={className} />;
    case 'performance':
    case 'theater':
      return <Ticket weight={weight} className={className} />;
    case 'daily':
    case 'notebook-pen':
      return <Notebook weight={weight} className={className} />;
    default:
      return <FolderSimple weight={weight} className={className} />;
  }
}
