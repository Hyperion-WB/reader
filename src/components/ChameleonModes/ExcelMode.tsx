import { ChameleonShell, type ChameleonProps } from './ChameleonShell';

export function ExcelMode(props: ChameleonProps) {
  return <ChameleonShell kind="excel" {...props} />;
}
