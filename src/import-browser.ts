/**
 * Importing a deck in the browser (`paperstage/import.js`): a PowerPoint
 * file or a PDF read into a paperstage outline on the reader's own device.
 * The page gives pdf.js, which it loads only when a PDF is chosen.
 */
import { DECK_IMPORT_MAX_BYTES, deckFileKind, importDeck } from "./import";

declare global {
  interface Window {
    PaperstageImport?: {
      importDeck: typeof importDeck;
      deckFileKind: typeof deckFileKind;
      maxBytes: number;
    };
  }
}

window.PaperstageImport = {
  importDeck,
  deckFileKind,
  maxBytes: DECK_IMPORT_MAX_BYTES,
};
