import { useEffect, useState } from 'react';
import { artUrl, stock } from '../utils';

/**
 * Real image (e.g. your Instagram photo) -> local artwork (public/art) -> themed stock photo.
 * The local artwork is always painted behind the <img>, so a section is never blank,
 * even when the internet photo is slow or blocked.
 */
export default function Img({ src, seed = 'yge', w = 800, h = 500, alt = '', className = '', style }) {
  const [stage, setStage] = useState(src ? 0 : 1);
  useEffect(() => setStage(src ? 0 : 1), [src]);
  const localArt = artUrl(seed);
  const art = { backgroundImage: `url("${localArt}")`, backgroundSize: 'cover', backgroundPosition: 'center' };
  if (stage > 2) return <div className={`img-ph ${className}`} style={{ ...art, ...style }} role="img" aria-label={alt} />;
  return (
    <img
      className={className}
      style={{ ...art, ...style }}
      src={stage === 0 ? src : stage === 1 ? localArt : stock(seed, w, h)}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setStage((s) => s + 1)}
    />
  );
}