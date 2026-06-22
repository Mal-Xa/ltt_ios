import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { LectureCard } from '@/components/cards/LectureCard';
import type { Lecture } from '@/types';

export default function LecturesPage() {
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [loading,  setLoading]  = useState(true);

  useEffect(() => {
    api.getLectures()
      .then(d => setLectures(d as Lecture[]))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Lectures</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Watch recorded lectures</p>
      </div>
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-48 rounded-xl bg-muted animate-pulse" />
          ))}
        </div>
      ) : lectures.length === 0 ? (
        <p className="text-muted-foreground">No lectures uploaded yet.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {lectures.map(l => <LectureCard key={l.id} lecture={l} />)}
        </div>
      )}
    </div>
  );
}
