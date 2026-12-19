import { Component, ErrorInfo, ReactNode } from "react";
import { logFromUi } from "../lib/log";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Names where the boundary sits in the log line ("render-view", "render-app"). */
  scope: string;
  /** When this changes, a shown error is cleared and the children are tried again. */
  resetKey?: string;
}

interface ErrorBoundaryState {
  failed: boolean;
}

/**
 * Catches an error thrown while rendering what is inside it, so that one broken view does not leave a
 * blank window. It shows a short message with a way to recover, and writes the error to the app's log
 * (the message is redacted there). The details are not shown to the person: they are in the log.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    void logFromUi("error", `render-${this.props.scope}`, error);
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center text-xs text-rose-700 dark:text-rose-300"
      >
        <p className="font-semibold">Something went wrong.</p>
        <p className="text-[11px] opacity-80">
          It was written to the log. You can try again, switch to another view, or reload.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => this.setState({ failed: false })}
            className="rounded-lg border border-rose-500/40 px-3 py-1 text-[11px] font-medium hover:bg-rose-500/15"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg border border-rose-500/40 px-3 py-1 text-[11px] font-medium hover:bg-rose-500/15"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}
