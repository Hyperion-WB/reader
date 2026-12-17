import { ChameleonShell, type ChameleonProps } from './ChameleonShell';

export function StickyNoteMode(props: ChameleonProps) {
  return <ChameleonShell kind="stickynote" {...props} />;
}
