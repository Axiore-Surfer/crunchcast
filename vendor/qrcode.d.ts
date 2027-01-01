// Only the parts CrunchCast uses, for the type checker.
export default function qrcode(size: number, errorCorrection: "L" | "M" | "Q" | "H"): {
  addData(text: string): void;
  make(): void;
  getModuleCount(): number;
  isDark(row: number, column: number): boolean;
};
