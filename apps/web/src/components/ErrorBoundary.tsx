import { Component, type ReactNode } from "react";

declare global {
  interface Window {
    /** The rescue page of public/boot.js. */
    partailorShowError?: (error: unknown) => void;
    __partailorStarted?: boolean;
    __partailorUnsupported?: boolean;
  }
}

/**
 * Instead of a white page when rendering fails: boot.js shows its rescue page (reload, backup, report, start on
 * the overview), which works without React and without the app's styles.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
    if (window.partailorShowError) window.partailorShowError(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    // Without boot.js (tests, a page cached from before it existed) at least say what happened.
    return window.partailorShowError ? null : (
      <p role="alert" style={{ padding: "2em" }}>
        Partailor ran into an error. <button onClick={() => window.location.reload()}>Reload</button>
      </p>
    );
  }
}
