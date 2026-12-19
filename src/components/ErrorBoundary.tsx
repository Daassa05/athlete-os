import { Component, type ReactNode } from "react";

// Shows what went wrong instead of a blank screen, with a way to recover.
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: { componentStack?: string | null }) { console.error("Athlete OS crashed:", error, info.componentStack); }
  render() {
    const e = this.state.error;
    if (!e) return this.props.children;
    const details = `${e.name}: ${e.message}\n${(e.stack || "").split("\n").slice(0, 6).join("\n")}\n${navigator.userAgent}`;
    return (
      <div style={{ minHeight: "100vh", background: "#0B0D12", color: "#fff", fontFamily: "-apple-system, Inter, sans-serif", padding: "48px 24px", maxWidth: 640, margin: "0 auto" }}>
        <h1 style={{ fontSize: 26, fontWeight: 600, margin: 0 }}>Something went wrong.</h1>
        <p style={{ opacity: 0.7, lineHeight: 1.5 }}>Your data is safe. Try reloading. If this keeps happening, copy the details below and send them over.</p>
        <pre style={{ whiteSpace: "pre-wrap", fontSize: 12, background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 16, padding: 16, opacity: 0.85 }}>{details}</pre>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <button onClick={() => location.reload()} style={btn(true)}>Reload</button>
          <button onClick={() => navigator.clipboard?.writeText(details)} style={btn(false)}>Copy details</button>
        </div>
      </div>
    );
  }
}
const btn = (primary: boolean) => ({ minHeight: 44, padding: "0 20px", borderRadius: 999, border: "1px solid rgba(255,255,255,.15)", background: primary ? "#fff" : "rgba(255,255,255,.08)", color: primary ? "#0B0D12" : "#fff", fontSize: 15, fontWeight: 600, cursor: "pointer" });
