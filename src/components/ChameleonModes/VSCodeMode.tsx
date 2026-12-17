import { ChameleonShell, type ChameleonProps } from './ChameleonShell';

export function VSCodeMode(props: ChameleonProps) {
  return <ChameleonShell kind="vscode" {...props} />;
}
