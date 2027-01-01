import { FullPageSpinner } from '@/components/ui/Spinner';
import { Suspense } from 'react';
import { CourseGenerator } from '@/components/admin/courses/CourseGenerator';

/** /admin/courses/generate — the AI Course Generator (?class=N&subject=key pre-fills it). */
export default function AdminCourseGeneratorPage() {
  return (
    <Suspense
      fallback={
        <FullPageSpinner label="Loading the generator…" />
      }
    >
      <CourseGenerator />
    </Suspense>
  );
}
