export type OperationMode = "integrated" | "standalone";
export const modeLabel = (mode: OperationMode) =>
  mode === "integrated"
    ? "Integrado ao meu sistema"
    : "Monitora 360 como sistema de rastreamento";
