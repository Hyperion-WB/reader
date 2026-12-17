import { ChameleonShell, type ChameleonProps } from './ChameleonShell';

export function PptMode(props: ChameleonProps) {
  return <ChameleonShell kind="ppt" {...props} />;
}
