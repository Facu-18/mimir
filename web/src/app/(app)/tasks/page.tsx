import { PagePlaceholder } from '@/features/shell/PagePlaceholder';

export default function TasksPage() {
  return (
    <PagePlaceholder toolbar={{ title: 'Tasks', subtitle: 'All projects' }} heading="The task list is coming in T6">
      Every task in one list, with a detail inspector.
    </PagePlaceholder>
  );
}
