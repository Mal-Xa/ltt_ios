import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { SubjectCard } from '@/components/cards/SubjectCard';
import type { Subject } from '@/types';

export default function SubjectsPage() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading,  setLoading]  = useState(true);

  useEffect(() => {
    api.getSubjects()
      .then(d => setSubjects(d as Subject[]))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Subjects</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Explore your learning paths</p>
      </div>
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-40 rounded-xl bg-muted animate-pulse" />
          ))}
        </div>
      ) : subjects.length === 0 ? (
        <p className="text-muted-foreground">No subjects found.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {subjects.map(s => <SubjectCard key={s.id} subject={s} />)}
        </div>
      )}
    </div>
  );
}
