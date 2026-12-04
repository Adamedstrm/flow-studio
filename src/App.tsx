import { EditorPage } from './components/editor/EditorPage';
import { OverviewPage } from './components/overview/OverviewPage';
import { Toasts } from './components/ui/Toasts';
import { useRoute } from './lib/router';

export function App() {
  const route = useRoute();
  return (
    <>
      {route.name === 'editor' ? <EditorPage key={route.workflowId} workflowId={route.workflowId} /> : <OverviewPage />}
      <Toasts />
    </>
  );
}
