import { MonitoraLogo } from "../../../components/ui/monitora-logo";

/** Logo oficial horizontal. A landing é sempre clara (color-scheme: light), então fixa a versão para fundo claro. */
export default function BrandMark() {
  return (
    <a href="#topo" className="sales-brand" aria-label="Monitora 360, início">
      <MonitoraLogo variant="horizontal" tone="on-light" width={196} decorative />
    </a>
  );
}
