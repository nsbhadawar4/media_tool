import { Gem, Heart, Star } from 'lucide-react';

const FACES = [Heart, Star, Gem];

/** Memory Match: three cards that flip over one after another, each showing a symbol. */
export function MemoryMatchLoader() {
  return (
    <div className="gl-visual" aria-hidden>
      <div className="gl-cards">
        {FACES.map((Face, i) => (
          <span key={i} className="gl-card">
            <b>?</b>
            <i>
              <Face className="h-6 w-6" fill="currentColor" />
            </i>
          </span>
        ))}
      </div>
    </div>
  );
}
