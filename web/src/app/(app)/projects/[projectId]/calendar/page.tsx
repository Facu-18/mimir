import { Suspense } from 'react';
import { CalendarScreen } from '@/features/calendar/CalendarScreen';

export default async function ProjectCalendarPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return (
    <Suspense>
      <CalendarScreen projectId={projectId} />
    </Suspense>
  );
}
