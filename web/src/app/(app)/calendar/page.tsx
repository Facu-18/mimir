import { Suspense } from 'react';
import { CalendarScreen } from '@/features/calendar/CalendarScreen';

/** The screen reads `?month` with `useSearchParams`, which needs a Suspense boundary to prerender. */
export default function CalendarPage() {
  return (
    <Suspense>
      <CalendarScreen />
    </Suspense>
  );
}
