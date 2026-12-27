import { BoardScreen } from '@/features/board/BoardScreen';

export default async function ProjectBoardPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <BoardScreen projectId={projectId} />;
}
