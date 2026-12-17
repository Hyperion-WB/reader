import { ChameleonShell, type ChameleonProps } from './ChameleonShell';

export function EmailMode(props: ChameleonProps) {
  return <ChameleonShell kind="email" {...props} />;
}
