import { ChameleonShell, type ChameleonProps } from './ChameleonShell';

export function ChatMode(props: ChameleonProps) {
  return <ChameleonShell kind="chat" {...props} />;
}
