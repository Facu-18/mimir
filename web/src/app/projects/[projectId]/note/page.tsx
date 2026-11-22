import { NotePagePlaceholder } from '@/features/note/NotePagePlaceholder';

export default async function ProjectNotePage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <NotePagePlaceholder projectId={projectId} />;
}
