import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Plus,
  Trash2,
  ArrowRight,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
import { AnnotationItem, AnnotationType, ProcessResponse } from '../types';
import { AnnotationCanvas } from './AnnotationCanvas';
import { apiUrl } from '../api';

interface PreviewSectionProps {
  data: ProcessResponse;
  annotations: AnnotationItem[];
  onChangeAnnotations: (next: AnnotationItem[]) => void;
  onGoToExport: () => void;
}

const ANNOTATION_TYPES: AnnotationType[] = [
  'equation',
  'text',
  'highlight',
  'underline',
  'arrow',
  'circle',
  'diagram',
];

export const PreviewSection: React.FC<PreviewSectionProps> = ({
  data,
  annotations,
  onChangeAnnotations,
  onGoToExport,
}) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(
    annotations[0]?.id ?? null
  );

  // Sync animation time smoothly at 60fps while audio plays
  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      if (audioRef.current) {
        setCurrentTime(audioRef.current.currentTime);
        if (!audioRef.current.paused && !audioRef.current.ended) {
          rafId = requestAnimationFrame(tick);
        }
      }
    };
    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play();
      setIsPlaying(true);
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const seekTo = (t: number) => {
    const clamped = Math.max(0, Math.min(data.audio_duration, t));
    if (audioRef.current) {
      audioRef.current.currentTime = clamped;
    }
    setCurrentTime(clamped);
  };

  const selected = annotations.find((a) => a.id === selectedId) ?? null;

  const updateAnnotation = (id: string, patch: Partial<AnnotationItem>) => {
    onChangeAnnotations(
      annotations.map((a) => (a.id === id ? { ...a, ...patch } : a))
    );
  };

  const handleMoveAnnotation = (id: string, newX: number, newY: number) => {
    updateAnnotation(id, { x: newX, y: newY });
  };

  const handleAddAnnotation = () => {
    const newId = `ann_${Date.now().toString().slice(-4)}`;
    const start = Math.round(currentTime * 10) / 10;
    const end = Math.min(data.audio_duration, Math.round((start + 2.0) * 10) / 10);
    const newAnn: AnnotationItem = {
      id: newId,
      type: 'text',
      content: 'New Note',
      x: 55,
      y: 20,
      width: 25,
      height: 6,
      x2: null,
      y2: null,
      startTime: start,
      endTime: Math.max(start + 0.5, end),
      color: '#1d4ed8',
      fontSize: 22,
      strokeWidth: 3,
      stepLabel: `Step ${annotations.length + 1}`,
    };
    onChangeAnnotations([...annotations, newAnn]);
    setSelectedId(newId);
  };

  const handleDeleteAnnotation = (id: string) => {
    const next = annotations.filter((a) => a.id !== id);
    onChangeAnnotations(next);
    if (selectedId === id) {
      setSelectedId(next[0]?.id ?? null);
    }
  };

  const activeSegment = data.transcript.find(
    (seg) => currentTime >= seg.start && currentTime <= seg.end
  );

  return (
    <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Synchronized Stage + Audio Controls */}
      <div className="lg:col-span-8 space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Synchronized Whiteboard Preview
              </h2>
              <p className="text-xs text-slate-500">
                Drag any annotation on the canvas to reposition it.
              </p>
            </div>
            <span className="text-xs font-mono bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md">
              {currentTime.toFixed(2)}s / {data.audio_duration.toFixed(2)}s
            </span>
          </div>

          <AnnotationCanvas
            imageUrl={apiUrl(data.image_url)}
            imageWidth={data.image_width}
            imageHeight={data.image_height}
            annotations={annotations}
            currentTime={currentTime}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onMoveAnnotation={handleMoveAnnotation}
          />

          {/* Audio Player & Timeline */}
          <audio
            ref={audioRef}
            src={apiUrl(data.audio_url)}
            onEnded={() => setIsPlaying(false)}
            onPause={() => setIsPlaying(false)}
            onPlay={() => setIsPlaying(true)}
            className="hidden"
          />

          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-indigo-600 text-white hover:bg-indigo-700 transition shrink-0"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                if (audioRef.current) audioRef.current.pause();
                setIsPlaying(false);
                seekTo(0);
              }}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition shrink-0"
              title="Restart"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <input
              type="range"
              min={0}
              max={data.audio_duration || 1}
              step={0.05}
              value={currentTime}
              onChange={(e) => seekTo(parseFloat(e.target.value))}
              className="w-full accent-indigo-600 cursor-pointer"
            />
          </div>

          {/* Active Transcript Subtitle */}
          <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-sm text-slate-700 min-h-[42px] flex items-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 mr-2 shrink-0">
              Teacher:
            </span>
            <span className="italic">
              {activeSegment ? activeSegment.text : 'Play or scrub timeline to preview explanation...'}
            </span>
          </div>
        </div>

        {/* Whisper Transcript Segments */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-slate-800 mb-2 flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-600" />
            Whisper Transcript (click any segment to jump)
          </h3>
          <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
            {data.transcript.map((seg, i) => {
              const active = currentTime >= seg.start && currentTime <= seg.end;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => seekTo(seg.start)}
                  className={`w-full text-left px-3 py-1.5 rounded-lg text-xs transition flex gap-2.5 ${
                    active
                      ? 'bg-indigo-50 text-indigo-900 border border-indigo-200'
                      : 'hover:bg-slate-50 text-slate-600'
                  }`}
                >
                  <span className="font-mono text-indigo-600 shrink-0">
                    {seg.start.toFixed(1)}s
                  </span>
                  <span>{seg.text}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Annotation List & Editor */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
              Annotations ({annotations.length})
            </h3>
            <button
              type="button"
              onClick={handleAddAnnotation}
              className="inline-flex items-center gap-1 text-xs font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100 px-2.5 py-1.5 rounded-lg transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>

          <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1 mb-4">
            {annotations.map((ann, idx) => (
              <div
                key={ann.id}
                onClick={() => {
                  setSelectedId(ann.id);
                  seekTo(ann.startTime + 0.3);
                }}
                className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs cursor-pointer transition ${
                  selectedId === ann.id
                    ? 'border-indigo-500 bg-indigo-50/70 text-indigo-950'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="truncate pr-2">
                  <span className="font-semibold uppercase text-[10px] text-indigo-600 mr-1.5">
                    #{idx + 1} {ann.type}
                  </span>
                  <span className="truncate">{ann.content || ann.stepLabel || '(shape)'}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-500 shrink-0">
                  {ann.startTime.toFixed(1)}s–{ann.endTime.toFixed(1)}s
                </span>
              </div>
            ))}
          </div>

          {/* Selected Annotation Editor */}
          {selected ? (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Edit Selected
                </span>
                <button
                  type="button"
                  onClick={() => handleDeleteAnnotation(selected.id)}
                  className="text-xs text-red-600 hover:text-red-700 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Type</label>
                  <select
                    value={selected.type}
                    onChange={(e) =>
                      updateAnnotation(selected.id, { type: e.target.value as AnnotationType })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  >
                    {ANNOTATION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={selected.color}
                      onChange={(e) => updateAnnotation(selected.id, { color: e.target.value })}
                      className="h-8 w-10 rounded border border-slate-300 cursor-pointer"
                    />
                    <span className="text-xs font-mono text-slate-500">{selected.color}</span>
                  </div>
                </div>
              </div>

              {(selected.type === 'equation' ||
                selected.type === 'text' ||
                selected.type === 'diagram') && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    {selected.type === 'equation'
                      ? 'LaTeX Equation'
                      : selected.type === 'diagram'
                      ? 'Diagram SVG Markup'
                      : 'Text Content'}
                  </label>
                  <textarea
                    rows={selected.type === 'diagram' ? 3 : 2}
                    value={selected.content}
                    onChange={(e) => updateAnnotation(selected.id, { content: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Start Time (s)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={data.audio_duration}
                    value={selected.startTime}
                    onChange={(e) =>
                      updateAnnotation(selected.id, { startTime: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    End Time (s)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={data.audio_duration}
                    value={selected.endTime}
                    onChange={(e) =>
                      updateAnnotation(selected.id, { endTime: parseFloat(e.target.value) || 0.5 })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">X (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={100}
                    value={selected.x}
                    onChange={(e) =>
                      updateAnnotation(selected.id, { x: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Y (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={100}
                    value={selected.y}
                    onChange={(e) =>
                      updateAnnotation(selected.id, { y: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Font Size
                  </label>
                  <input
                    type="number"
                    min={12}
                    max={64}
                    value={selected.fontSize}
                    onChange={(e) =>
                      updateAnnotation(selected.id, { fontSize: parseFloat(e.target.value) || 22 })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Width (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={1}
                    max={100}
                    value={selected.width ?? 25}
                    onChange={(e) =>
                      updateAnnotation(selected.id, { width: parseFloat(e.target.value) || 20 })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400 text-center py-4">
              Select an annotation to edit its text, timing, or position.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onGoToExport}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 transition"
        >
          Proceed to Export MP4
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
