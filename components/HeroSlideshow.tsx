import type { CSSProperties } from 'react';
import Image from 'next/image';

/**
 * Cinematic hero background: each photo drifts slowly (a "Ken Burns" zoom and
 * pan) while the set cross-fades on a loop. Pure CSS (see .hero-slide in
 * globals.css), so it needs no JavaScript and costs nothing to render.
 *
 * The first slide sits underneath the rest and is always visible, so it is
 * what shows before the animation starts and for visitors who prefer reduced
 * motion. Each later slide fades in over it in turn.
 */
const SLIDES = [
  { src: '/images/STERLINGONE.png', alt: 'A close protection officer escorting a client from a vehicle', origin: '70% 40%' },
  { src: '/images/EPB1.png', alt: 'Two protection officers walking a client to a waiting car at night', origin: '75% 50%' },
  { src: '/images/CPTRAINING.png', alt: 'Close protection officers on duty outside a London hotel', origin: '80% 45%' },
  { src: '/images/TACT1.png', alt: 'A security specialist reviewing equipment in a control room', origin: '65% 40%' },
  { src: '/images/LDN.png', alt: 'The London skyline at night', origin: '85% 35%' },
] as const;

/** Seconds each slide is on screen before the next one fades in. */
const HOLD = 7;

export function HeroSlideshow() {
  const cycle = HOLD * SLIDES.length;
  return (
    <div className="absolute inset-0 -z-20 overflow-hidden bg-ink-950">
      {SLIDES.map((s, i) => (
        <div
          key={s.src}
          className={
            i === 0
              ? 'absolute inset-0'
              : `absolute inset-0 ${i === SLIDES.length - 1 ? 'hero-slide-last' : 'hero-slide'}`
          }
          style={
            i === 0
              ? undefined
              : ({
                  '--hero-cycle': `${cycle}s`,
                  animationDelay: `${i * HOLD}s`,
                } as CSSProperties)
          }
        >
          <Image
            src={s.src}
            alt={i === 0 ? s.alt : ''}
            fill
            priority={i === 0}
            loading={i === 0 ? undefined : 'lazy'}
            sizes="100vw"
            quality={70}
            className="hero-kenburns select-none object-cover object-center"
            style={{ transformOrigin: s.origin, animationDelay: `${-i * 4}s` }}
            draggable={false}
          />
        </div>
      ))}
    </div>
  );
}
