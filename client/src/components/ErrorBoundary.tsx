import { Component, type ReactNode } from 'react';

type Props = { children: ReactNode };
type State = { failed: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('[qatfa] ui error', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <div style={{ textAlign: 'center', maxWidth: 420 }}>
          <h1 style={{ fontSize: 22, marginBottom: 8 }}>حدث خلل غير متوقع</h1>
          <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 18 }}>
            أعد تحميل الصفحة لمتابعة استخدام قطفة. ملفاتك المحفوظة لن تتأثر.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            إعادة التحميل
          </button>
        </div>
      </div>
    );
  }
}
