import { useEffect, useState } from 'react';
import { PenTool, UploadCloud, Eye, Film } from 'lucide-react';
import { apiUrl } from './api';
import { AnnotationItem, ProcessResponse } from './types';
import { UploadSection } from './components/UploadSection';
import { PreviewSection } from './components/PreviewSection';
import { ExportSection } from './components/ExportSection';

type Tab = 'upload' | 'preview' | 'export';

export function App() {
  const [activeTab, setActiveTab] = useState<Tab>('upload');
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [processData, setProcessData] = useState<ProcessResponse | null>(null);
  const [annotations, setAnnotations] = useState<AnnotationItem[]>([]);

  useEffect(() => {
    fetch(apiUrl('/api/health'))
      .then((r) => r.json())
      .then((d) => {
        if (typeof d.gemini_configured === 'boolean') {
          setGeminiConfigured(d.gemini_configured);
        }
      })
      .catch(() => {});
  }, []);

  const handleProcessed = (data: ProcessResponse) => {
    setProcessData(data);
    setAnnotations(data.annotations);
    setActiveTab('preview');
  };

  const steps: { id: Tab; label: string; icon: typeof UploadCloud; disabled: boolean }[] = [
    { id: 'upload', label: '1. Upload', icon: UploadCloud, disabled: false },
    { id: 'preview', label: '2. Preview & Edit', icon: Eye, disabled: !processData },
    { id: 'export', label: '3. Export MP4', icon: Film, disabled: !processData },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <PenTool className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 leading-tight">
                PW Teacher Annotation Generator
              </h1>
              <p className="text-xs text-slate-500">
                Whisper + Gemini + KaTeX + FFmpeg
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            {steps.map((step) => {
              const Icon = step.icon;
              const isActive = activeTab === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  disabled={step.disabled}
                  onClick={() => setActiveTab(step.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                    isActive
                      ? 'bg-white text-indigo-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {step.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'upload' && (
          <UploadSection
            geminiConfigured={geminiConfigured}
            onProcessed={handleProcessed}
          />
        )}

        {activeTab === 'preview' && processData && (
          <PreviewSection
            data={processData}
            annotations={annotations}
            onChangeAnnotations={setAnnotations}
            onGoToExport={() => setActiveTab('export')}
          />
        )}

        {activeTab === 'export' && processData && (
          <ExportSection
            jobId={processData.job_id}
            audioDuration={processData.audio_duration}
            annotations={annotations}
            onBackToPreview={() => setActiveTab('preview')}
          />
        )}
      </main>
    </div>
  );
}

export default App;
