"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Job } from '@/types';
import { Button } from '@/components/ui/button';
import { 
  History as HistoryIcon, 
  FileAudio, 
  ChevronRight, 
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2
} from 'lucide-react';
import { format } from 'date-fns';

export default function HistoryPage() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;

    const fetchHistory = async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/history/${user.uid}`);
        if (!res.ok) throw new Error('Failed to fetch history');
        const data = await res.json();
        setJobs(data);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchHistory();
  }, [user]);

  if (!user) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <h1 className="text-2xl font-bold">Please sign in to view your history</h1>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-12">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-3">
          <HistoryIcon className="h-8 w-8 text-indigo-600" />
          <h1 className="text-2xl font-bold text-gray-900">Your Transcripts</h1>
        </div>
        <Link href="/upload">
          <Button variant="outline">New Upload</Button>
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 text-indigo-600 animate-spin" />
        </div>
      ) : jobs.length === 0 ? (
        <div className="bg-white rounded-2xl border p-20 text-center">
          <FileAudio className="h-16 w-16 text-gray-200 mx-auto mb-4" />
          <h2 className="text-xl font-medium text-gray-900 mb-2">No transcripts yet</h2>
          <p className="text-gray-500 mb-8">Upload your first audio or video file to get started.</p>
          <Link href="/upload">
            <Button>Upload Now</Button>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {jobs.map((job) => (
            <Link 
              key={job.id} 
              href={`/transcript/${job.id}`}
              className="group block bg-white rounded-xl border p-6 hover:border-indigo-300 hover:shadow-sm transition-all"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className={`p-3 rounded-lg ${
                    job.status === 'completed' ? 'bg-indigo-50 text-indigo-600' : 
                    job.status === 'error' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600 animate-pulse'
                  }`}>
                    <FileAudio className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-900 group-hover:text-indigo-600 transition-colors">
                      {job.fileName}
                    </h3>
                    <div className="flex items-center gap-4 mt-1 text-sm text-gray-400">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {format(job.createdAt, 'MMM d, h:mm a')}
                      </span>
                      <span className="capitalize">{job.modelMode} quality</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-6">
                  <div className="flex flex-col items-end">
                    <div className={`flex items-center gap-1.5 text-sm font-bold ${
                      job.status === 'completed' ? 'text-emerald-600' : 
                      job.status === 'error' ? 'text-red-600' : 'text-amber-500'
                    }`}>
                      {job.status === 'completed' && <CheckCircle2 className="h-4 w-4" />}
                      {job.status === 'error' && <AlertCircle className="h-4 w-4" />}
                      <span className="capitalize">{job.status}</span>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 text-gray-300 group-hover:text-indigo-400 group-hover:translate-x-1 transition-all" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
