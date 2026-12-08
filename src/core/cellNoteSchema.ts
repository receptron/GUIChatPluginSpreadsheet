/**
 * The tool schema of a sheet's `notes` (read by cellNotes.ts).
 */

export const CELL_NOTES_SCHEMA = {
  type: "array",
  description:
    'Optional. Notes on cells, shown when the cell is pointed at and written to Excel as notes: where a number came from, an assumption, what to check, e.g. [{"cell": "B3", "text": "Growth rate from the 2024 annual report, p. 12"}]. One note per cell.',
  items: {
    type: "object",
    properties: {
      cell: { type: "string", description: "One cell on this sheet, e.g. B3." },
      text: { type: "string", description: "The note." },
      author: { type: "string", description: "Optional. Who wrote it." },
    },
    required: ["cell", "text"],
  },
};
