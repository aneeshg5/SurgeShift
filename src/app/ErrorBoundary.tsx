import { Component, type ReactNode } from 'react'

export class ErrorBoundary extends Component<{ children: ReactNode }, { message?: string }> {
  override state: { message?: string } = {}

  static getDerivedStateFromError(error: unknown) {
    return { message: error instanceof Error ? error.message : String(error) }
  }

  override render() {
    if (this.state.message === undefined) return this.props.children
    return (
      <div className="loading" role="alert">
        <p>SurgeShift stopped working: {this.state.message}</p>
        <button onClick={() => location.reload()}>Reload</button>
      </div>
    )
  }
}
