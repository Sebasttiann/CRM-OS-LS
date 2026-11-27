import { KnowledgeTabs } from "./knowledge-tabs";

export default function KnowledgeLayout({ children }: LayoutProps<"/conocimiento">) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Base de conocimiento</h1>
        <p className="text-sm text-muted">La información del negocio con la que responde el agente. Pon solo lo que se le pueda contar a un cliente.</p>
      </div>
      <KnowledgeTabs />
      {children}
    </div>
  );
}
