import type { AlertButton, AlertOptions } from "react-native";

type Notice = { title: string; message: string; buttons: AlertButton[]; options?: AlertOptions };
type Listener = (notice: Notice | null) => void;
const queue: Notice[] = [];
let listener: Listener | null = null;
function emit() { listener?.(queue[0] ?? null); }
export function subscribeFeedback(next: Listener) { listener = next; emit(); return () => { if (listener === next) listener = null; }; }
export function dismissFeedback(index: number) {
  const notice = queue.shift(); emit();
  void notice?.buttons[index]?.onPress?.();
}
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
    queue.push({ title, message: message ?? "", buttons: buttons?.length ? buttons : [{ text: "OK" }], options }); emit();
  },
};
