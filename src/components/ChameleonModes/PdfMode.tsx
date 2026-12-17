import { ChameleonShell, type ChameleonProps } from './ChameleonShell';

export function PdfMode(props: ChameleonProps) {
  return <ChameleonShell kind="pdf" {...props} />;
}
