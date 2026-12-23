import { Component, type ReactNode } from "react";

/**
 * A screen that breaks shows this instead of a blank page. `resetKey` (the address) clears it, so
 * going Back or Home works. Scores are safe: each one is saved as it's typed.
 */
export default class ErrorBoundary extends Component<{ resetKey: string; children: ReactNode }, { failed: string | null }> {
  state = { failed: null as string | null };
  static getDerivedStateFromError() { return { failed: "" }; }
  componentDidCatch(e: unknown) { console.error(e); this.setState({ failed: this.props.resetKey }); }
  componentDidUpdate() {
    if (this.state.failed && this.state.failed !== this.props.resetKey) this.setState({ failed: null });
  }
  render() {
    if (this.state.failed === null) return this.props.children;
    return (
      <div className="center"><div className="welcome" role="alert">
        <h2>This screen stopped working</h2>
        <p className="muted">Your saved scores are safe. Reload to carry on.</p>
        <button className="btn primary" onClick={() => location.reload()}>Reload</button>
      </div></div>
    );
  }
}
