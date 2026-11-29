import React, { useState } from 'react';
import { Upload, Image as ImageIcon, Volume2, Sparkles, AlertCircle, KeyRound } from 'lucide-react';
import { ProcessResponse } from '../types';
import { apiUrl } from '../api';

interface UploadSectionProps {
  geminiConfigured: boolean;
  onProcessed: (data: ProcessResponse) => void;
}

export const UploadSection: React.FC<UploadSectionProps> = ({
  geminiConfigured,
  onProcessed,
}) => {
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioPreview, setAudioPreview] = useState<string | null>(null);
  const [apiKeyOverride, setApiKeyOverride] = useState('');
  const [showKeyInput, setShowKeyInput] = useState(!geminiConfigured);
  const [loading, setLoading] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setError(null);
  };

  const handleAudioChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioFile(file);
    setAudioPreview(URL.createObjectURL(file));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageFile || !audioFile) {
      setError('Please upload both a question image (PNG/JPG) and a teacher audio file (MP3/WAV).');
      return;
    }

    setLoading(true);
    setError(null);
    setStatusText('Transcribing audio with Whisper & generating teacher annotations with Gemini...');

    try {
      const formData = new FormData();
      formData.append('image', imageFile);
      formData.append('audio', audioFile);
      if (apiKeyOverride.trim()) {
        formData.append('gemini_api_key', apiKeyOverride.trim());
      }

      const res = await fetch(apiUrl('/api/process'), {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const rawText = await res.text();
        let detail = `Server error (${res.status})`;
        try {
          const errData = JSON.parse(rawText);
          if (errData.detail) detail = errData.detail;
        } catch {
          if (rawText.trim()) detail = `${detail}: ${rawText.slice(0, 200)}`;
        }
        throw new Error(detail);
      }

      const data: ProcessResponse = await res.json();
      onProcessed(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to process files.');
    } finally {
      setLoading(false);
      setStatusText('');
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
        <div className="mb-6">
          <h2 className="text-xl font-semibold text-slate-900">Upload Lesson Materials</h2>
          <p className="text-sm text-slate-500 mt-1">
            Upload a question image and the teacher&apos;s audio explanation. Whisper will transcribe the audio
            and Gemini will generate synchronized handwriting-style annotations.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Image Upload */}
            <div className="flex flex-col">
              <label className="text-sm font-medium text-slate-700 mb-2 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-indigo-600" />
                1. Question Image (PNG / JPG)
              </label>
              <label className="flex-1 flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-5 cursor-pointer hover:border-indigo-500 hover:bg-indigo-50/40 transition min-h-[210px]">
                {imagePreview ? (
                  <div className="w-full flex flex-col items-center gap-2">
                    <img
                      src={imagePreview}
                      alt="Question preview"
                      className="max-h-40 rounded-lg object-contain border border-slate-200"
                    />
                    <span className="text-xs text-slate-600 truncate max-w-full">{imageFile?.name}</span>
                  </div>
                ) : (
                  <div className="text-center">
                    <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                    <p className="text-sm font-medium text-slate-700">Click to select question image</p>
                    <p className="text-xs text-slate-400 mt-1">PNG or JPG</p>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg"
                  onChange={handleImageChange}
                  className="hidden"
                />
              </label>
            </div>

            {/* Audio Upload */}
            <div className="flex flex-col">
              <label className="text-sm font-medium text-slate-700 mb-2 flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-indigo-600" />
                2. Teacher Audio Explanation (MP3 / WAV)
              </label>
              <label className="flex-1 flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-5 cursor-pointer hover:border-indigo-500 hover:bg-indigo-50/40 transition min-h-[210px]">
                {audioPreview ? (
                  <div className="w-full flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
                    <Volume2 className="w-8 h-8 text-indigo-600" />
                    <span className="text-xs font-medium text-slate-700 truncate max-w-full">
                      {audioFile?.name}
                    </span>
                    <audio controls src={audioPreview} className="w-full h-9" />
                    <span className="text-xs text-indigo-600 hover:underline">Click box to replace</span>
                  </div>
                ) : (
                  <div className="text-center">
                    <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                    <p className="text-sm font-medium text-slate-700">Click to select audio file</p>
                    <p className="text-xs text-slate-400 mt-1">MP3, WAV, M4A, or OGG</p>
                  </div>
                )}
                <input
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg"
                  onChange={handleAudioChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Optional Gemini API key override */}
          <div className="border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setShowKeyInput((v) => !v)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {geminiConfigured
                ? 'Gemini API Key configured in .env (click to override)'
                : 'Gemini API Key required (set in backend/.env or enter below)'}
            </button>
            {showKeyInput && (
              <input
                type="password"
                value={apiKeyOverride}
                onChange={(e) => setApiKeyOverride(e.target.value)}
                placeholder="AIza... (optional if GEMINI_API_KEY is set in backend/.env)"
                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading && (
            <div className="flex items-center gap-3 rounded-xl bg-indigo-50 border border-indigo-200 p-4 text-sm text-indigo-800">
              <div className="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin shrink-0" />
              <span>{statusText}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading || !imageFile || !audioFile}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              <Sparkles className="w-4 h-4" />
              {loading ? 'Processing...' : 'Generate Annotations'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
