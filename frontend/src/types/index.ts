export interface TranscriptSegment {
  start: number;
  end: number;
  speaker: string;
  text: string;
}

export interface Job {
  id: string;
  userId: string;
  fileName: string;
  status: 'processing' | 'completed' | 'error';
  createdAt: number;
  updatedAt: number;
  audioUrl: string;
  modelMode: 'fast' | 'balanced' | 'accurate';
  segments?: TranscriptSegment[];
  logs?: string;
  error?: string;
}

export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}
