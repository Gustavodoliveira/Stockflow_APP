import type { ProductionDatePickerProps } from "./ProductionDatePicker";
export default function ProductionDatePicker({ value, onChange, onClose }: ProductionDatePickerProps) {
  const formatted = `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  return <input type="date" aria-label="Data da produção" value={formatted} style={{ margin: 16, padding: 12, borderRadius: 8, background: "#17264a", color: "#fff", border: "1px solid #467cb5", colorScheme: "dark" }}
    onChange={event => {
      const [year, month, day] = event.target.value.split("-").map(Number);
      if (year && month && day) { onChange(new Date(year, month - 1, day, 12)); onClose(); }
    }} />;
}
