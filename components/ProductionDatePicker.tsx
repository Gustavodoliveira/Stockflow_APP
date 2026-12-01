import DateTimePicker from "@react-native-community/datetimepicker";
import { Platform } from "react-native";
export type ProductionDatePickerProps = { value: Date; onChange: (date: Date) => void; onClose: () => void };
export default function ProductionDatePicker({ value, onChange, onClose }: ProductionDatePickerProps) {
  return <DateTimePicker value={value} mode="date" display={Platform.OS === "ios" ? "spinner" : "default"}
    onChange={(_, selected) => { if (Platform.OS !== "ios") onClose(); if (selected) onChange(selected); }} />;
}
