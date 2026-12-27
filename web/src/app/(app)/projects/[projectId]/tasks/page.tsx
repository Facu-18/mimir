import { TasksScreen } from '@/features/tasks/TasksScreen';

export default async function ProjectTasksPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <TasksScreen projectId={projectId} />;
}
