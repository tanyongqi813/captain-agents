import { Component, Fragment, type ReactNode } from 'react';
import { Button } from './Button.tsx';

type Props = { children: ReactNode };
type State = { failed: boolean; tick: number };

// 窗口最外层的出错页（docs/ui-spec.md「出错页」）。
// 错误对象不进状态、不进页面：原文、路径和令牌都不能让主人看见。
export class RenderErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, tick: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  recover = (): void => {
    this.setState(state => ({ failed: false, tick: state.tick + 1 }));
  };

  render(): ReactNode {
    if (this.state.failed) {
      return <div className="app"><main className="main"><section className="panel"><div className="empty">
        <p role="alert" className="notice notice-bad">界面没能显示出来。已经保存的设置还在。</p>
        <Button variant="primary" autoFocus onClick={this.recover}>重新读取</Button>
      </div></section></main></div>;
    }
    return <Fragment key={this.state.tick}>{this.props.children}</Fragment>;
  }
}
