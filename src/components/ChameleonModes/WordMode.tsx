import { ChameleonShell, type ChameleonProps } from './ChameleonShell';

export function WordMode(props: ChameleonProps) {
  return <ChameleonShell kind="word" {...props} />;
}
