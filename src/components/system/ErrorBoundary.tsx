import { Component, type ErrorInfo, type ReactNode } from 'react';
import { recordException } from '../../services/crashlyticsService';
import { ErrorState } from '../ui/ErrorState';

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
    recordException(error, {
      type: 'react_component_crash',
      componentStack: errorInfo.componentStack,
    });
  }

  public render() {
    if (this.state.hasError) {
      // Outside the language provider, so the page's own language says which one to use.
      const bm = document.documentElement.lang !== 'en';
      return (
        <div className="min-h-screen flex items-center justify-center p-6">
          <ErrorState
            title={bm ? 'Ada masalah pada skrin ini' : 'This screen has a problem'}
            description={bm ? 'Muat semula aplikasi. Tempahan yang sudah dihantar tidak hilang.' : 'Reload the app. Bookings you have already sent are safe.'}
            onRetry={() => window.location.reload()}
            retryLabel={bm ? 'Muat semula' : 'Reload'}
            className="w-full max-w-lg"
          />
        </div>
      );
    }

    return this.props.children;
  }
}
