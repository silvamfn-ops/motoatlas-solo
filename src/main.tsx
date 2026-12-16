import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : String(error),
    };
  }

  handleClearCache = () => {
    try {
      localStorage.removeItem('motoatlas_replay_sessions_v1');
    } catch {}
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            backgroundColor: '#020617',
            color: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            textAlign: 'center',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          <div
            style={{
              maxWidth: '420px',
              backgroundColor: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '16px',
              padding: '24px',
            }}
          >
            <h1 style={{ fontSize: '18px', fontWeight: 800, marginBottom: '8px', color: '#fbbf24' }}>
              Erro ao carregar a interface
            </h1>
            <p style={{ fontSize: '13px', color: '#cbd5e1', marginBottom: '12px', lineHeight: 1.5 }}>
              Ocorreu um problema ao ler os dados guardados no navegador. Podes limpar a cache local
              para restaurar a aplicação.
            </p>
            {this.state.errorMessage && (
              <pre
                style={{
                  fontSize: '11px',
                  backgroundColor: '#020617',
                  color: '#f87171',
                  padding: '8px',
                  borderRadius: '8px',
                  overflowX: 'auto',
                  marginBottom: '16px',
                }}
              >
                {this.state.errorMessage}
              </pre>
            )}
            <button
              type="button"
              onClick={this.handleClearCache}
              style={{
                backgroundColor: '#f59e0b',
                color: '#020617',
                border: 'none',
                borderRadius: '10px',
                padding: '10px 16px',
                fontSize: '13px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              Limpar Cache Local
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>
);
