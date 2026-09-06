import { Component, type ReactNode } from 'react';
import { useWorkflowLocale } from '@/lib/workflow-locale';

interface Props { children: ReactNode; }
interface State { hasError: boolean; error?: Error; }

function ErrorFallback({ retry }: { retry: () => void }) {
  const { tx } = useWorkflowLocale();
  return <div role="alert" className="flex flex-col items-center justify-center gap-3 py-20 text-center">
    <p className="text-lg font-semibold text-destructive">{tx('页面渲染出错')}</p>
    <p className="max-w-md text-sm text-muted-foreground">{tx('请重试；如果问题持续，请刷新页面。')}</p>
    <button onClick={retry} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">{tx('重试')}</button>
  </div>;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return <ErrorFallback retry={() => this.setState({ hasError: false, error: undefined })} />;
    }
    return this.props.children;
  }
}
