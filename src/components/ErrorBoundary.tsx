import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected interface error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-stone-200 rounded-xl p-6 sm:p-8 space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#9A3412]">
              <AlertTriangle className="w-4 h-4" />
              Display Recovery
            </div>
            <h1 className="font-serif text-2xl font-semibold text-[#1C1917]">
              Something interrupted this view
            </h1>
            <p className="text-sm text-stone-600 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#1C1917] text-white rounded-lg hover:bg-stone-800"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Restore View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
