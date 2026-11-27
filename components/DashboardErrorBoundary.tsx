"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";

type Props = { children: ReactNode };
type State = { hasError: boolean; message: string };

/**
 * Prevents agent/network/render failures from blanking the whole schedule UI.
 */
export class DashboardErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || "Unexpected dashboard error",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ScheduleDashboard crashed:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-lg p-6">
          <div className="ui-enter-scale ui-surface border-rose-500/25 bg-rose-50/90 p-5">
            <div className="ui-reveal-lines space-y-2">
              <div className="flex items-center gap-2 text-rose-800">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <h2 className="font-display text-sm font-semibold tracking-tight">
                  Dashboard recovery mode
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-rose-700">
                {this.state.message}. The previous schedule state was not mutated
                by this crash. Reload the page to continue.
              </p>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: "" })}
                className="ui-btn rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white hover:bg-brand-dark"
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default DashboardErrorBoundary;
