import { PagePlaceholder } from '@/features/shell/PagePlaceholder';

export default function BoardPage() {
  return (
    <PagePlaceholder toolbar={{ title: 'Board', subtitle: 'All projects' }} heading="The board is coming in T5">
      Your tasks as To do, In progress, and Done columns, with drag and drop.
    </PagePlaceholder>
  );
}
