"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { storage } from '@/lib/firebase';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { Button } from '@/components/ui/button';
import { Upload, FileAudio, Settings, CheckCircle, AlertCircle } from 'lucide-react';

export default function UploadPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  
  // Config
  const [modelMode, setModelMode] = useState<'fast' | 'balanced' | 'accurate'>('balanced');
  const [nmin, setNmin] = useState(1);
  const [nmax, setNmax] = useState(2);
  const [diarize, setDiarize] = useState(true);

  if (!user) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <h1 className="text-2xl font-bold">Please sign in to upload files</h1>
      </div>
    );
  }

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setError(null);

    const storagePath = `uploads/${user.uid}/${Date.now()}_${file.name}`;
    const storageRef = ref(storage, storagePath);
    const uploadTask = uploadBytesResumable(storageRef, file);

    uploadTask.on('state_changed',
      (snapshot) => {
        const p = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
        setProgress(p);
      },
      (err) => {
        setError(err.message);
        setUploading(false);
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
          
          // Call Backend
          const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/transcribe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              storage_url: downloadUrl,
              file_name: file.name,
              user_id: user.uid,
              model_mode: modelMode,
              nmin: diarize ? nmin : null,
              nmax: diarize ? nmax : null,
              diarize: diarize
            })
          });

          if (!res.ok) throw new Error('Failed to start transcription');
          const { job_id } = await res.json();
          router.push(`/transcript/${job_id}`);
        } catch (err: any) {
          setError(err.message);
          setUploading(false);
        }
      }
    );
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <div className="bg-white rounded-2xl shadow-sm border p-8">
        <div className="flex items-center gap-3 mb-8">
          <Upload className="h-8 w-8 text-indigo-600" />
          <h1 className="text-2xl font-bold text-gray-900">Upload Media</h1>
        </div>

        <div 
          className={`border-2 border-dashed rounded-xl p-12 text-center transition-colors ${
            file ? 'border-indigo-400 bg-indigo-50' : 'border-gray-200 hover:border-indigo-400'
          }`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
          }}
        >
          {file ? (
            <div className="flex flex-col items-center">
              <FileAudio className="h-12 w-12 text-indigo-600 mb-4" />
              <p className="font-medium text-gray-900">{file.name}</p>
              <p className="text-sm text-gray-500">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
              <button 
                onClick={() => setFile(null)}
                className="mt-4 text-sm text-red-600 hover:underline"
              >
                Remove
              </button>
            </div>
          ) : (
            <div>
              <input
                type="file"
                id="file-upload"
                className="hidden"
                accept="audio/*,video/*"
                onChange={(e) => e.target.files?.[0] && setFile(e.target.files[0])}
              />
              <label htmlFor="file-upload" className="cursor-pointer">
                <Upload className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <p className="text-lg font-medium text-gray-900">Click to upload or drag and drop</p>
                <p className="text-sm text-gray-500 mt-2">MP3, WAV, M4A, MP4 (Max 100MB)</p>
              </label>
            </div>
          )}
        </div>

        {file && !uploading && (
          <div className="mt-8 space-y-6">
            <div className="border-t pt-6">
              <div className="flex items-center gap-2 mb-4 text-gray-900 font-semibold">
                <Settings className="h-5 w-5" />
                <h2>Pipeline Settings</h2>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Transcription Quality</label>
                  <select 
                    value={modelMode}
                    onChange={(e) => setModelMode(e.target.value as any)}
                    className="w-full rounded-lg border-gray-300 focus:border-indigo-500 focus:ring-indigo-500 shadow-sm"
                  >
                    <option value="fast">Fast (Small Model)</option>
                    <option value="balanced">Balanced (Medium Model)</option>
                    <option value="accurate">Accurate (Large-v2 Model)</option>
                  </select>
                </div>

                <div className="flex flex-col justify-end">
                   <label className="flex items-center gap-2 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={diarize}
                        onChange={(e) => setDiarize(e.target.checked)}
                        className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="text-sm font-medium text-gray-700">Enable Speaker Diarization</span>
                   </label>
                </div>

                {diarize && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Min Speakers</label>
                      <input 
                        type="number" 
                        min={1} 
                        value={nmin}
                        onChange={(e) => setNmin(parseInt(e.target.value))}
                        className="w-full rounded-lg border-gray-300 focus:border-indigo-500 focus:ring-indigo-500 shadow-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Max Speakers</label>
                      <input 
                        type="number" 
                        min={1} 
                        value={nmax}
                        onChange={(e) => setNmax(parseInt(e.target.value))}
                        className="w-full rounded-lg border-gray-300 focus:border-indigo-500 focus:ring-indigo-500 shadow-sm"
                      />
                    </div>
                  </>
                )}
              </div>
            </div>

            <Button 
              size="lg" 
              className="w-full"
              onClick={handleUpload}
            >
              Start Processing
            </Button>
          </div>
        )}

        {uploading && (
          <div className="mt-8">
            <div className="flex justify-between text-sm font-medium text-gray-900 mb-2">
              <span>Uploading to Firebase...</span>
              <span>{Math.round(progress)}%</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div 
                className="bg-indigo-600 h-2 rounded-full transition-all duration-300" 
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-4 text-sm text-gray-500 text-center italic">
              After upload, transcription will start automatically in the background.
            </p>
          </div>
        )}

        {error && (
          <div className="mt-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3 text-red-700">
            <AlertCircle className="h-5 w-5 flex-none" />
            <p className="text-sm">{error}</p>
          </div>
        )}
      </div>
    </div>
  );
}
