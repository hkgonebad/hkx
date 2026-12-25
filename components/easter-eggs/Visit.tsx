import { pageTicket } from "@/lib/reward-service";
import type { Visit } from "@/lib/easter-eggs";
import { VisitMarker } from "@/contexts/EasterEggContext";

// Only successfully rendered public pages issue a receipt. Never include a slug or a chat ID.
export default function PageVisit({ section }: { section: Visit }) {
  const proof = pageTicket(section);
  return proof ? <VisitMarker route={section} proof={proof} /> : null;
}
