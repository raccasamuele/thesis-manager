/**
 * Modello comune di un documento letto da qualsiasi sorgente (Google Doc, .docx, cartella locale):
 * una sequenza di blocchi più i commenti. Nessuna sorgente scrive mai nel documento.
 */
export type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "para"; text: string };

export interface DocComment {
  id: string;
  author: string;
  text: string;
  /** Testo del documento a cui il commento è ancorato, se noto. */
  quote?: string;
  /** Indice del blocco a cui il commento è ancorato, se noto. */
  blockIndex?: number;
  date?: string;
  resolved?: boolean;
  replies?: number;
}

export interface SourceDoc {
  blocks: Block[];
  comments: DocComment[];
  /** Informazioni accessorie (equazioni, note, revisioni) solo a scopo diagnostico. */
  stats?: Record<string, number>;
}
