"use client";

import { useEffect, useState, useRef, useMemo } from 'react';
import { useParams } from 'next/navigation';
import WaveSurfer from 'wavesurfer.js';
import { Job, TranscriptSegment } from '@/types';
import { Button } from '@/components/ui/button';
import { 
  Play, Pause, Download, Clock, 
  MessageSquare, ChevronRight, Loader2,
  FileJson, FileText, Table, Terminal
} from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/components/ui/button';

const SPEAKER_COLORS: Record<string, string> = {
  'speaker_1': 'bg-blue-100 text-blue-700 border-blue-200',
  'speaker_2': 'bg-purple-100 text-purple-700 border-purple-200',
  'speaker_3': 'bg-emerald-100 text-emerald-700 border-emerald-200',
  'speaker_4': 'bg-amber-100 text-amber-700 border-amber-200',
  'speaker_5': 'bg-rose-100 text-rose-700 border-rose-200',
  'unknown': 'bg-gray-100 text-gray-700 border-gray-200',
};

export default function TranscriptViewer() {
  const { id } = useParams();
  const [job, setJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Waveform
  const waveformRef = useRef<HTMLDivElement>(null);
  const wavesurfer = useRef<WaveSurfer | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  // Polling
  useEffect(() => {
    let interval: NodeJS.Timeout;

    const fetchJob = async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/job/${id}`);
        if (!res.ok) throw new Error('Job not found');
        const data = await res.json();
        setJob(data);
        setLoading(false);

        if (data.status === 'completed' || data.status === 'error') {
          clearInterval(interval);
        }
      } catch (err: any) {
        setError(err.message);
        setLoading(false);
        clearInterval(interval);
      }
    };

    fetchJob();
    interval = setInterval(fetchJob, 3000);

    return () => clearInterval(interval);
  }, [id]);

  // Initialize WaveSurfer
  useEffect(() => {
    if (!job?.audioUrl || !waveformRef.current || job.status !== 'completed') return;

    wavesurfer.current = WaveSurfer.create({
      container: waveformRef.current,
      waveColor: '#6366f1',
      progressColor: '#4338ca',
      cursorColor: '#4338ca',
      barWidth: 2,
      barGap: 3,
      height: 80,
      hideScrollbar: true,
    });

    wavesurfer.current.load(job.audioUrl);

    wavesurfer.current.on('play', () => setIsPlaying(true));
    wavesurfer.current.on('pause', () => setIsPlaying(false));
    wavesurfer.current.on('audioprocess', (time) => setCurrentTime(time));
    wavesurfer.current.on('click', (time) => setCurrentTime(time));

    return () => {
      wavesurfer.current?.destroy();
    };
  }, [job?.audioUrl, job?.status]);

  const togglePlay = () => {
    wavesurfer.current?.playPause();
  };

  const seekTo = (time: number) => {
    if (wavesurfer.current) {
      const duration = wavesurfer.current.getDuration();
      wavesurfer.current.seekTo(time / duration);
      wavesurfer.current.play();
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 10);
    return `${mins}:${secs.toString().padStart(2, '0')}.${ms}`;
  };

  const handleExport = (format: string) => {
     if (!job?.segments) return;
     
     let content = "";
     let mimeType = "text/plain";
     let extension = format;

     if (format === 'json') {
       content = JSON.stringify(job.segments, null, 2);
       mimeType = "application/json";
     } else if (format === 'csv') {
       content = "start,end,speaker,text\n" + job.segments.map(s => `${s.start},${s.end},${s.speaker},"${s.text.replace(/"/g, '""')}"`).join("\n");
       mimeType = "text/csv";
     } else if (format === 'srt') {
       content = job.segments.map((s, i) => {
         const formatSrtTime = (seconds: number) => {
           const date = new Date(seconds * 1000);
           return date.toISOString().substr(11, 12).replace('.', ',');
         };
         return `${i + 1}\n${formatSrtTime(s.start)} --> ${formatSrtTime(s.end)}\n${s.speaker}: ${s.text}\n`;
       }).join("\n");
     } else {
       content = job.segments.map(s => `[${formatTime(s.start)}] ${s.speaker}: ${s.text}`).join("\n");
     }

     const blob = new Blob([content], { type: mimeType });
     const url = URL.createObjectURL(blob);
     const a = document.createElement('a');
     a.href = url;
     a.download = `${job.fileName}_transcript.${extension}`;
     a.click();
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <Loader2 className="h-12 w-12 text-indigo-600 animate-spin mb-4" />
        <p className="text-gray-600 font-medium">Loading project...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-xl mx-auto mt-20 p-8 bg-white rounded-2xl shadow-sm border border-red-100 text-center">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Something went wrong</h1>
        <p className="text-gray-600 mb-6">{error}</p>
        <Button onClick={() => window.location.reload()}>Try Again</Button>
      </div>
    );
  }

  if (job?.status === 'processing') {
    return (
      <div className="max-w-3xl mx-auto mt-20 p-12 bg-white rounded-3xl shadow-sm border text-center">
        <div className="relative w-24 h-24 mx-auto mb-8">
          <div className="absolute inset-0 border-4 border-indigo-100 rounded-full"></div>
          <div className="absolute inset-0 border-4 border-indigo-600 rounded-full border-t-transparent animate-spin"></div>
        </div>
        <h1 className="text-3xl font-bold text-gray-900 mb-4">Transcription in Progress</h1>
        <p className="text-lg text-gray-600 mb-8">
          WhisperX is currently processing your file: <span className="font-semibold text-indigo-600">{job.fileName}</span>
        </p>
        <div className="bg-slate-50 rounded-xl p-6 text-left font-mono text-sm max-h-60 overflow-y-auto mb-8 border">
          <p className="text-slate-400 mb-2">// Server Logs</p>
          {job.logs ? (
            <pre className="whitespace-pre-wrap text-slate-700">{job.logs.split('\n').pop()}</pre>
          ) : (
            <p className="text-slate-400 italic">Initializing ML pipeline...</p>
          )}
        </div>
        <p className="text-sm text-gray-500 italic">This usually takes about 20-30% of the audio duration.</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">{job?.fileName}</h1>
          <p className="text-gray-500 mt-1">Processed on {job?.createdAt ? format(job.createdAt, 'PPP p') : ''}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="dropdown relative group">
            <Button variant="outline" className="gap-2">
              <Download className="h-4 w-4" /> Export
            </Button>
            <div className="absolute right-0 top-full mt-2 w-48 bg-white border rounded-xl shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 overflow-hidden">
               <button onClick={() => handleExport('json')} className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center gap-3 text-sm">
                 <FileJson className="h-4 w-4 text-amber-500" /> JSON
               </button>
               <button onClick={() => handleExport('csv')} className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center gap-3 text-sm">
                 <Table className="h-4 w-4 text-emerald-500" /> CSV
               </button>
               <button onClick={() => handleExport('srt')} className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center gap-3 text-sm">
                 <Terminal className="h-4 w-4 text-blue-500" /> SRT
               </button>
               <button onClick={() => handleExport('txt')} className="w-full px-4 py-3 text-left hover:bg-slate-50 flex items-center gap-3 text-sm border-t">
                 <FileText className="h-4 w-4 text-slate-500" /> Plain Text
               </button>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        {/* Left Column: Transcript */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-2xl shadow-sm border p-6 min-h-[600px]">
            <div className="flex items-center justify-between mb-8 pb-4 border-b">
               <div className="flex items-center gap-2">
                 <MessageSquare className="h-5 w-5 text-indigo-600" />
                 <h2 className="font-bold text-xl">Transcript</h2>
               </div>
               <div className="text-sm text-gray-400">
                 {job?.segments?.length || 0} segments detected
               </div>
            </div>

            <div className="space-y-6">
              {job?.segments?.map((segment, idx) => {
                const isActive = currentTime >= segment.start && currentTime <= segment.end;
                return (
                  <div 
                    key={idx}
                    className={cn(
                      "p-4 rounded-xl border transition-all cursor-pointer group hover:shadow-md",
                      isActive ? "bg-indigo-50 border-indigo-200 ring-1 ring-indigo-200" : "bg-white border-transparent"
                    )}
                    onClick={() => seekTo(segment.start)}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className={cn(
                        "text-xs font-bold px-2 py-1 rounded-md border uppercase tracking-wider",
                        SPEAKER_COLORS[segment.speaker] || SPEAKER_COLORS['unknown']
                      )}>
                        {segment.speaker}
                      </span>
                      <span className="text-xs font-medium text-slate-400 flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatTime(segment.start)}
                      </span>
                    </div>
                    <p className={cn(
                      "text-slate-700 leading-relaxed",
                      isActive ? "text-slate-900 font-medium" : ""
                    )}>
                      {segment.text}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Audio & Stats */}
        <div className="lg:col-span-1 sticky top-24 space-y-6">
          <div className="bg-slate-900 rounded-3xl p-8 text-white shadow-xl">
            <h3 className="font-bold mb-6 flex items-center gap-2">
              <div className="h-2 w-2 bg-indigo-500 rounded-full animate-pulse" />
              Audio Player
            </h3>
            
            <div ref={waveformRef} className="mb-8" />

            <div className="flex flex-col items-center">
              <div className="text-4xl font-mono font-bold mb-8 tabular-nums tracking-tighter">
                {formatTime(currentTime)}
              </div>

              <div className="flex items-center gap-6">
                <button 
                  onClick={() => {
                    if (wavesurfer.current) {
                      wavesurfer.current.skip(-5);
                    }
                  }}
                  className="p-2 hover:text-indigo-400 transition-colors"
                >
                  <ChevronRight className="h-6 w-6 rotate-180" />
                </button>
                <button 
                  onClick={togglePlay}
                  className="h-16 w-16 bg-white rounded-full flex items-center justify-center text-slate-900 hover:scale-105 transition-transform"
                >
                  {isPlaying ? <Pause className="fill-current h-6 w-6" /> : <Play className="fill-current h-6 w-6 ml-1" />}
                </button>
                <button 
                  onClick={() => {
                    if (wavesurfer.current) {
                      wavesurfer.current.skip(5);
                    }
                  }}
                  className="p-2 hover:text-indigo-400 transition-colors"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl border p-6">
            <h4 className="font-bold mb-4 text-slate-900">Job Details</h4>
            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Model Quality</span>
                <span className="font-medium text-slate-900 capitalize">{job?.modelMode}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Duration</span>
                <span className="font-medium text-slate-900">
                  {job?.segments?.length ? formatTime(job.segments[job.segments.length-1].end) : 'N/A'}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Speakers</span>
                <span className="font-medium text-slate-900">
                  {new Set(job?.segments?.map(s => s.speaker)).size}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
