import React, { useMemo, useRef, useState } from 'react';
import katex from 'katex';
import { AnnotationItem } from '../types';

interface AnnotationCanvasProps {
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  annotations: AnnotationItem[];
  currentTime: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onMoveAnnotation: (id: string, newX: number, newY: number) => void;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

const EquationHtml: React.FC<{ latex: string }> = ({ latex }) => {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex || '', {
        throwOnError: false,
        displayMode: false,
      });
    } catch {
      return latex;
    }
  }, [latex]);

  return <span dangerouslySetInnerHTML={{ __html: html }} />;
};

export const AnnotationCanvas: React.FC<AnnotationCanvasProps> = ({
  imageUrl,
  imageWidth,
  imageHeight,
  annotations,
  currentTime,
  selectedId,
  onSelect,
  onMoveAnnotation,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const handlePointerDown = (e: React.PointerEvent, ann: AnnotationItem) => {
    e.stopPropagation();
    onSelect(ann.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging({
      id: ann.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: ann.x,
      origY: ann.y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const dxPct = ((e.clientX - dragging.startClientX) / rect.width) * 100;
    const dyPct = ((e.clientY - dragging.startClientY) / rect.height) * 100;
    const nextX = Math.max(0, Math.min(96, Math.round((dragging.origX + dxPct) * 10) / 10));
    const nextY = Math.max(0, Math.min(96, Math.round((dragging.origY + dyPct) * 10) / 10));
    onMoveAnnotation(dragging.id, nextX, nextY);
  };

  const handlePointerUp = () => {
    setDragging(null);
  };

  return (
    <div
      ref={stageRef}
      onClick={() => onSelect(null)}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className="relative w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm select-none"
      style={{ aspectRatio: `${imageWidth} / ${imageHeight}` }}
    >
      <img
        src={imageUrl}
        alt="Question"
        className="absolute inset-0 w-full h-full object-fill pointer-events-none"
      />

      {/* SVG Layer for highlights, underlines, circles, arrows, diagrams */}
      <svg
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        {annotations.map((ann) => {
          const dur = Math.max(0.15, ann.endTime - ann.startTime);
          const rawP = clamp01((currentTime - ann.startTime) / dur);
          const p = rawP;
          if (p <= 0) return null;

          const x = ann.x * 10;
          const y = ann.y * 10;
          const w = (ann.width ?? 25) * 10;
          const h = (ann.height ?? 6) * 10;
          const x2 = ann.x2 != null ? ann.x2 * 10 : x + w;
          const y2 = ann.y2 != null ? ann.y2 * 10 : y;

          if (ann.type === 'highlight') {
            return (
              <rect
                key={ann.id}
                x={x}
                y={y}
                width={w * p}
                height={h}
                rx={6}
                fill={ann.color || '#facc15'}
                fillOpacity={0.38}
              />
            );
          }

          if (ann.type === 'underline') {
            const len = Math.hypot(x2 - x, y2 - y) + 20;
            return (
              <path
                key={ann.id}
                d={`M ${x} ${y} Q ${(x + x2) / 2} ${y + 6} ${x2} ${y2}`}
                stroke={ann.color || '#dc2626'}
                strokeWidth={(ann.strokeWidth || 3) * 1.3}
                strokeLinecap="round"
                fill="none"
                strokeDasharray={len}
                strokeDashoffset={len * (1 - p)}
              />
            );
          }

          if (ann.type === 'circle') {
            const rx = Math.max(12, w / 2);
            const ry = Math.max(12, h / 2);
            const approxLen = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
            return (
              <ellipse
                key={ann.id}
                cx={x + w / 2}
                cy={y + h / 2}
                rx={rx}
                ry={ry}
                stroke={ann.color || '#dc2626'}
                strokeWidth={(ann.strokeWidth || 3) * 1.3}
                fill="none"
                strokeDasharray={approxLen}
                strokeDashoffset={approxLen * (1 - p)}
              />
            );
          }

          if (ann.type === 'arrow') {
            const len = Math.hypot(x2 - x, y2 - y) || 1;
            const angle = Math.atan2(y2 - y, x2 - x);
            const headLen = 18;
            const hx1 = x2 - headLen * Math.cos(angle - Math.PI / 6);
            const hy1 = y2 - headLen * Math.sin(angle - Math.PI / 6);
            const hx2 = x2 - headLen * Math.cos(angle + Math.PI / 6);
            const hy2 = y2 - headLen * Math.sin(angle + Math.PI / 6);
            return (
              <g key={ann.id}>
                <line
                  x1={x}
                  y1={y}
                  x2={x2}
                  y2={y2}
                  stroke={ann.color || '#dc2626'}
                  strokeWidth={(ann.strokeWidth || 3) * 1.3}
                  strokeLinecap="round"
                  strokeDasharray={len}
                  strokeDashoffset={len * (1 - p)}
                />
                {p > 0.85 && (
                  <polyline
                    points={`${hx1},${hy1} ${x2},${y2} ${hx2},${hy2}`}
                    stroke={ann.color || '#dc2626'}
                    strokeWidth={(ann.strokeWidth || 3) * 1.3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                    opacity={(p - 0.85) / 0.15}
                  />
                )}
              </g>
            );
          }

          if (ann.type === 'diagram') {
            return (
              <svg
                key={ann.id}
                x={x}
                y={y}
                width={w}
                height={h}
                viewBox="0 0 100 100"
                style={{ color: ann.color || '#7c3aed', opacity: p }}
                dangerouslySetInnerHTML={{ __html: ann.content || '' }}
              />
            );
          }

          return null;
        })}
      </svg>

      {/* HTML Layer for equations, handwritten text, and interactive selection/drag handles */}
      <div className="absolute inset-0">
        {annotations.map((ann) => {
          const dur = Math.max(0.15, ann.endTime - ann.startTime);
          const rawP = clamp01((currentTime - ann.startTime) / dur);
          const p = rawP;
          const isSelected = selectedId === ann.id;
          const isHtmlType = ann.type === 'equation' || ann.type === 'text';

          // Always render a subtle interactive handle if selected, or when visible
          if (!isHtmlType && !isSelected && p <= 0) return null;

          if (isHtmlType) {
            if (p <= 0 && !isSelected) return null;
            const visibleP = p > 0 ? p : isSelected ? 1 : 0;
            const isWriting = p > 0 && p < 0.99;
            return (
              <div
                key={ann.id}
                onPointerDown={(e) => handlePointerDown(e, ann)}
                onClick={(e) => e.stopPropagation()}
                style={{
                  left: `${ann.x}%`,
                  top: `${ann.y}%`,
                  color: ann.color || '#1d4ed8',
                  fontSize: `clamp(11px, ${(ann.fontSize || 22) * 0.09}vw, ${ann.fontSize || 22}px)`,
                  opacity: p > 0 ? 1 : 0.45,
                }}
                className={`absolute cursor-move leading-tight whitespace-nowrap px-1 rounded ${
                  ann.type === 'text' ? 'handwriting-font font-semibold' : 'font-medium'
                } ${isSelected ? 'ring-2 ring-indigo-500 bg-indigo-50/40' : 'hover:ring-1 hover:ring-indigo-300'}`}
              >
                <span
                  style={{
                    display: 'inline-block',
                    clipPath: `inset(-15% ${(1 - visibleP) * 100}% -15% 0%)`,
                  }}
                >
                  {ann.type === 'equation' ? <EquationHtml latex={ann.content} /> : ann.content}
                </span>
                {isWriting && (
                  <svg
                    viewBox="0 0 24 24"
                    className="w-6 h-6 absolute pointer-events-none drop-shadow"
                    style={{
                      left: `${visibleP * 100}%`,
                      top: '55%',
                      transform: 'translate(-2px, -22px)',
                    }}
                    fill="none"
                  >
                    <path
                      d="M3 21L4.5 15.5L16.5 3.5C17.3 2.7 18.7 2.7 19.5 3.5L20.5 4.5C21.3 5.3 21.3 6.7 20.5 7.5L8.5 19.5L3 21Z"
                      fill="#ffffff"
                      stroke={ann.color || '#1d4ed8'}
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    <path d="M14.5 5.5L18.5 9.5" stroke={ann.color || '#1d4ed8'} strokeWidth="2" />
                    <circle cx="3" cy="21" r="1.8" fill={ann.color || '#1d4ed8'} />
                  </svg>
                )}
              </div>
            );
          }

          // Interactive drag box for SVG annotations
          return (
            <div
              key={ann.id}
              onPointerDown={(e) => handlePointerDown(e, ann)}
              onClick={(e) => e.stopPropagation()}
              style={{
                left: `${ann.x}%`,
                top: `${ann.y}%`,
                width: `${ann.width ?? 18}%`,
                height: `${ann.height ?? 6}%`,
              }}
              className={`absolute cursor-move rounded ${
                isSelected ? 'ring-2 ring-indigo-500 bg-indigo-500/10' : 'hover:ring-1 hover:ring-indigo-300/60'
              }`}
              title={`${ann.type} (drag to move)`}
            />
          );
        })}
      </div>
    </div>
  );
};
