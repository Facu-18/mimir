import { NoteScreen } from '@/features/note/NoteScreen';

export default async function ProjectNotePage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <NoteScreen projectId={projectId} />;
}
