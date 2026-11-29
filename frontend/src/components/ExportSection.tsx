import React, { useState } from 'react';
import { Download, Film, AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';
import { AnnotationItem, ExportResponse } from '../types';
import { apiUrl } from '../api';

interface ExportSectionProps {
  jobId: string;
  audioDuration: number;
  annotations: AnnotationItem[];
  onBackToPreview: () => void;
}

export const ExportSection: React.FC<ExportSectionProps> = ({
  jobId,
  audioDuration,
  annotations,
  onBackToPreview,
}) => {
  const [fps, setFps] = useState(20);
  const [rendering, setRendering] = useState(false);
  const [exportResult, setExportResult] = useState<ExportResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async () => {
    setRendering(true);
    setError(null);

    try {
      const res = await fetch(apiUrl('/api/export'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          job_id: jobId,
          annotations,
          fps,
        }),
      });

      if (!res.ok) {
        const rawText = await res.text();
        let detail = `Export failed (${res.status})`;
        try {
          const errData = JSON.parse(rawText);
          if (errData.detail) detail = errData.detail;
        } catch {
          if (rawText.trim()) detail = `${detail}: ${rawText.slice(0, 200)}`;
        }
        throw new Error(detail);
      }

      const data: ExportResponse = await res.json();
      setExportResult(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to export video.');
    } finally {
      setRendering(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Export Annotated Lesson Video</h2>
            <p className="text-sm text-slate-500 mt-1">
              Renders progressive handwriting animations over the original question image and muxes
              the original teacher audio into an MP4.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToPreview}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 self-start"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Preview
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50 rounded-xl p-4 border border-slate-200">
          <div>
            <div className="text-xs text-slate-500">Total Annotations</div>
            <div className="text-lg font-semibold text-slate-900">{annotations.length}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Audio Duration</div>
            <div className="text-lg font-semibold text-slate-900">{audioDuration.toFixed(2)}s</div>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Frame Rate (FPS)</label>
            <select
              value={fps}
              onChange={(e) => setFps(Number(e.target.value))}
              disabled={rendering}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium"
            >
              <option value={15}>15 FPS (Fastest)</option>
              <option value={20}>20 FPS (Balanced)</option>
              <option value={24}>24 FPS (Smooth)</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={handleExport}
            disabled={rendering}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 transition"
          >
            <Film className="w-4 h-4" />
            {rendering ? 'Rendering MP4 Video...' : 'Generate MP4 Video'}
          </button>

          {rendering && (
            <div className="flex items-center gap-2 text-sm text-indigo-700">
              <div className="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
              <span>Rendering frames &amp; encoding with FFmpeg...</span>
            </div>
          )}
        </div>

        {exportResult && (
          <div className="border-t border-slate-200 pt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-emerald-700 text-sm font-medium">
                <CheckCircle2 className="w-5 h-5" />
                <span>
                  MP4 Ready ({exportResult.duration.toFixed(2)}s •{' '}
                  {formatBytes(exportResult.file_size_bytes)})
                </span>
              </div>
              <a
                href={apiUrl(exportResult.video_url)}
                download={`pw_annotated_${jobId}.mp4`}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition shadow-sm"
              >
                <Download className="w-4 h-4" />
                Download MP4
              </a>
            </div>

            <video
              key={exportResult.video_url}
              controls
              src={apiUrl(exportResult.video_url)}
              className="w-full rounded-xl border border-slate-200 bg-black max-h-[520px]"
            />
          </div>
        )}
      </div>
    </div>
  );
};
