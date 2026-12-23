import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { IconButton } from './IconButton';

interface CarouselProps {
  children: ReactNode;
}

export function Carousel({ children }: CarouselProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const scrollBy = (offset: number) => {
    scrollRef.current?.scrollBy({ left: offset, behavior: 'smooth' });
  };

  return (
    <div className="relative group/carousel">
      <div
        ref={scrollRef}
        className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 scroll-smooth snap-x"
      >
        {children}
      </div>
      <div className="hidden md:flex items-center gap-1 absolute -top-10 right-0">
        <IconButton aria-label="Scroll left" onClick={() => scrollBy(-360)}>
          <ChevronLeft className="w-4 h-4" />
        </IconButton>
        <IconButton aria-label="Scroll right" onClick={() => scrollBy(360)}>
          <ChevronRight className="w-4 h-4" />
        </IconButton>
      </div>
    </div>
  );
}
