import { Component, type ComponentChildren } from 'preact';

type Props = { children: ComponentChildren; resetKey: string };
type State = { failed: boolean; key: string };

/**
 * If a screen breaks, show a plain message instead of a blank page; the tab buttons keep working,
 * so Settings and its backup are always one tap away. Switching tabs tries again.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null;
  }

  componentDidCatch(error: unknown) {
    console.error(error);
    this.setState({ failed: true });
  }

  render() {
    if (this.state.failed) {
      return (
        <p class="message message-warn" role="alert">
          This screen could not open. Your data is safe. Try another tab, or save a backup in Settings.
        </p>
      );
    }
    return this.props.children;
  }
}
