import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ClearMind ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let parsedError: string | null = null;
    try {
      const parsed = JSON.parse(this.state.message) as { error?: string };
      if (parsed && typeof parsed.error === 'string') {
        parsedError = parsed.error;
      }
    } catch {
      // Non-JSON error message
    }

    return (
      <div className="min-h-screen bg-[#000000] text-[#F5F5F5] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[#0D0D0D] border border-[#262626] p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FB7185]/15 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-[#FB7185]" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-[#F5F5F5]">
                Sync or Workspace Error
              </h1>
              <p className="text-xs text-[#A3A3A3]">
                Your local cached items are safe. Reload to reconnect.
              </p>
            </div>
          </div>

          <p className="text-xs text-[#FB7185] bg-[#000000] border border-[#262626] rounded-xl p-3 break-words">
            {parsedError || this.state.message}
          </p>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E5E5E5] text-[#000000] text-xs font-semibold inline-flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Reload ClearMind GTD</span>
          </button>
        </div>
      </div>
    );
  }
}
