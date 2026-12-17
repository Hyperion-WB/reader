import { ChameleonShell, type ChameleonProps } from './ChameleonShell';

export function TickerBarMode(props: ChameleonProps) {
  return <ChameleonShell kind="ticker" {...props} />;
}
