import { Component } from 'react'

export default class AppErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    console.error(this.props.label || 'Hub error', error)
  }

  render() {
    if (!this.state.error) return this.props.children
    if (this.props.fallback) return this.props.fallback
    return (
      <div className="app-error-recovery" role="alert">
        <h1>Something went wrong</h1>
        <p>Your saved product edits are still in this browser. Refresh the page to try again.</p>
        <button type="button" className="button primary" onClick={() => this.setState({ error: null })}>Try again</button>
      </div>
    )
  }
}
