import React, { useMemo } from 'react';
import { PatternData } from '../types';
import { generatePatternThumbnail } from '../utils/thumbnailGenerator';

interface PatternThumbnailProps {
  pattern: PatternData;
  className?: string;
}

const MAX_THUMBNAIL_CACHE = 120;
const thumbnailCache = new Map<string, string>();

export const PatternThumbnail: React.FC<PatternThumbnailProps> = React.memo(({ pattern, className = '' }) => {
  const thumbnailSrc = useMemo(() => {
    const rowsHash = pattern.rows
      ? pattern.rows.map((r) => `${r.GB1},${r.GB2},${r.GB3},${r.GB4},${r.GB5},${r.GB6}`).join('|')
      : '';
    const gbHash = pattern.guideBars
      ? Object.values(pattern.guideBars)
          .map(
            (g) =>
              `${g.id}:${g.active}:${g.color}:${(g.threadingArray || [])
                .map((b) => (b ? '1' : '0'))
                .join('')}`
          )
          .join(';')
      : '';
    const maxN = pattern.safety?.maxAllowedNeedleNumber ?? 15;
    const cacheKey = `${pattern.id}_${maxN}_${rowsHash}_${gbHash}`;

    const cached = thumbnailCache.get(cacheKey);
    if (cached) return cached;

    const generated = generatePatternThumbnail(pattern);
    if (generated) {
      if (thumbnailCache.size >= MAX_THUMBNAIL_CACHE) {
        const oldestKey = thumbnailCache.keys().next().value;
        if (oldestKey !== undefined) thumbnailCache.delete(oldestKey);
      }
      thumbnailCache.set(cacheKey, generated);
    }
    return generated;
  }, [pattern]);

  if (!thumbnailSrc) {
    return (
      <div
        className={`w-28 h-20 bg-slate-900 border border-slate-800 rounded-md flex items-center justify-center text-slate-500 text-xs shrink-0 ${className}`}
      >
        <span>Önizleme</span>
      </div>
    );
  }

  return (
    <div
      className={`relative w-28 h-20 rounded-md overflow-hidden border border-slate-700/60 bg-[#070b14] shrink-0 shadow-inner group-hover:border-cyan-500/50 transition-colors ${className}`}
    >
      <img
        src={thumbnailSrc}
        alt={pattern.title}
        loading="lazy"
        decoding="async"
        className="w-full h-full object-contain"
      />
    </div>
  );
});

PatternThumbnail.displayName = 'PatternThumbnail';
