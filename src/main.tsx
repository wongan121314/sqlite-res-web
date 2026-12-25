import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker safely without wiping user storage or causing reload loops offline.
try {
  registerSW({
    immediate: true,
    onRegisterError() {
      // Non-fatal: app continues working normally from memory/localStorage/IndexedDB.
    },
  });
} catch {
  // Ignore SW registration errors on restricted WebViews.
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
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
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch() {
    // Keep error contained to recovery UI rather than crashing the installed PWA.
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100dvh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            backgroundColor: '#f7f8fa',
            color: '#101828',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div
            style={{
              maxWidth: '400px',
              width: '100%',
              backgroundColor: '#ffffff',
              border: '1px solid #e4e7ec',
              borderRadius: '16px',
              padding: '24px',
              textAlign: 'center',
            }}
          >
            <h1 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px' }}>
              Fieldbase recovered from an error
            </h1>
            <p style={{ fontSize: '13.5px', color: '#475467', marginBottom: '16px' }}>
              Your saved libraries and records are still stored safely on this device.
            </p>
            {this.state.message && (
              <p
                style={{
                  fontSize: '11.5px',
                  fontFamily: 'monospace',
                  color: '#667085',
                  backgroundColor: '#f1f3f6',
                  borderRadius: '8px',
                  padding: '8px',
                  marginBottom: '16px',
                  wordBreak: 'break-word',
                }}
              >
                {this.state.message}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                height: '38px',
                padding: '0 20px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: '#1d5ce0',
                color: '#ffffff',
                fontSize: '13.5px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Reload Fieldbase
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </React.StrictMode>
  );
}
