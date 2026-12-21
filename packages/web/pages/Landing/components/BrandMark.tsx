import { MonitoraLogo } from "../../../components/ui/monitora-logo";

/** Logo oficial com slogan (guia da marca: apresentação, rodapé). Segue o tema da página. */
export default function BrandMark() {
  return (
    <a href="#topo" className="sales-brand" aria-label="Monitora 360, início">
      <MonitoraLogo variant="slogan" width={180} decorative />
    </a>
  );
}
