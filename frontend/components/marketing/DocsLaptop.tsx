"use client";

import { useState } from "react";
import { File as FileIcon, FileSpreadsheet, FileText, Files, FolderClosed, RotateCcw, Search, Trash2, type LucideIcon } from "lucide-react";
import { cn } from "@/utils/cn";

type DocKind = "pdf" | "word" | "excel" | "text";
type Filter = "all" | DocKind | "trash";

/** How each file type looks: the icon on its coloured tile and the extension badge. */
const KIND: Record<DocKind, { icon: LucideIcon; color: string; badge: string }> = {
  pdf: { icon: FileText, color: "#dc2626", badge: "PDF" },
  word: { icon: FileText, color: "#2563eb", badge: "DOCX" },
  excel: { icon: FileSpreadsheet, color: "#16a34a", badge: "XLSX" },
  text: { icon: FileIcon, color: "#6b7280", badge: "TXT" },
};

/** The sidebar: the file-type filters, as in the app's Documents library. */
const FILTERS: readonly { id: Filter; icon: LucideIcon; label: string }[] = [
  { id: "all", icon: Files, label: "All Files" },
  { id: "pdf", icon: FileText, label: "PDFs" },
  { id: "word", icon: FileText, label: "Word" },
  { id: "excel", icon: FileSpreadsheet, label: "Excel" },
  { id: "text", icon: FileIcon, label: "Text" },
  { id: "trash", icon: Trash2, label: "Trash" },
];

/** Example files (names and sizes are illustrations, not anyone's data). */
const FILES: readonly { kind: DocKind; name: string; meta: string }[] = [
  { kind: "pdf", name: "Rental agreement.pdf", meta: "2.1 MB" },
  { kind: "word", name: "Cover letter.docx", meta: "48 KB" },
  { kind: "excel", name: "Monthly budget.xlsx", meta: "96 KB" },
  { kind: "text", name: "Packing list.txt", meta: "2 KB" },
  { kind: "pdf", name: "Class 3 maths worksheet.pdf", meta: "640 KB" },
  { kind: "pdf", name: "School fee receipt.pdf", meta: "310 KB" },
  { kind: "pdf", name: "Passport scan.pdf", meta: "1.4 MB" },
  { kind: "word", name: "Holiday homework.docx", meta: "120 KB" },
  { kind: "word", name: "Parent meeting notes.docx", meta: "36 KB" },
  { kind: "excel", name: "Exam marks 2026.xlsx", meta: "54 KB" },
  { kind: "excel", name: "Grocery tracker.xlsx", meta: "22 KB" },
  { kind: "text", name: "Wi-Fi setup notes.txt", meta: "1 KB" },
  { kind: "text", name: "Reading list.txt", meta: "3 KB" },
];

const TRASH: readonly { kind: DocKind; name: string; meta: string }[] = [
  { kind: "word", name: "Old resume.docx", meta: "Deleted 2 days ago" },
  { kind: "excel", name: "Draft budget.xlsx", meta: "Deleted 5 days ago" },
  { kind: "pdf", name: "Expired insurance.pdf", meta: "Deleted 9 days ago" },
];

/** The rows a filter shows: All shows the first few of everything, Trash its own list. */
function rowsFor(filter: Filter) {
  if (filter === "all") return FILES.slice(0, 5);
  if (filter === "trash") return TRASH;
  return FILES.filter((file) => file.kind === filter);
}

/**
 * A laptop showing the Documents library, in the light theme. The sidebar works: picking a filter
 * shows that type's files (or the Trash, with a restore button on each), like the real library.
 * Kept flat on purpose: a 3D tilt makes the browser resample the screen, which blurs its small text and icons.
 */
export function DocsLaptop() {
  const [filter, setFilter] = useState<Filter>("all");
  const rows = rowsFor(filter);
  const current = FILTERS.find((f) => f.id === filter)!;

  return (
    <div className="relative mx-auto w-full max-w-[600px]">
      {/* Lid: aluminium edge, white bezel, the screen in the light theme. */}
      <div className="rounded-t-[1.4rem] bg-gradient-to-b from-[#e5e7eb] to-[#b8bec6] p-[3px]">
        <div className="rounded-t-[1.25rem] bg-white p-2.5 sm:p-3.5">
          <div className="aspect-[16/10] overflow-hidden rounded-lg bg-[#FBF6F3] text-[#111417]">
            {/* Top bar */}
            <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3 sm:px-5 sm:pt-4">
              <span className="flex min-w-0 items-center gap-2 text-sm font-bold sm:text-base">
                <FolderClosed aria-hidden className="h-4 w-4 shrink-0 text-[#F59E0B] sm:h-5 sm:w-5" /> Documents
                <span className="truncate text-[10px] font-semibold text-[#266569] sm:text-xs">/ {current.label}</span>
              </span>
              <span aria-hidden className="flex w-2/5 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[9px] text-[#555b60] sm:text-[11px]">
                <Search className="h-3 w-3" /> Search files...
              </span>
            </div>
            <div className="grid h-[calc(100%-3.25rem)] grid-cols-[30%_1fr] gap-2 px-2 pb-2 sm:gap-3 sm:px-3 sm:pb-3">
              {/* Sidebar */}
              <ul aria-label="Document filters" className="space-y-0.5 rounded-lg bg-white p-1.5 sm:space-y-1 sm:p-2">
                {FILTERS.map(({ id, icon: Icon, label }) => {
                  const active = id === filter;
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        onClick={() => setFilter(id)}
                        aria-pressed={active}
                        className={cn(
                          "flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-left text-[9px] font-medium transition-colors duration-200 sm:gap-2 sm:py-1.5 sm:text-[11px]",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6BB3E2]/60",
                          active ? "bg-[#266569] text-white" : "text-[#3b4146] hover:bg-[#FBF6F3] hover:text-[#266569]",
                        )}
                      >
                        <Icon aria-hidden className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" /> {label}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {/* Files: re-keyed per filter, so the new list eases in. */}
              <ul key={filter} aria-live="polite" aria-label={`${current.label}: ${rows.length} files`} className="space-y-1.5 overflow-hidden sm:space-y-2">
                {rows.map(({ kind, name, meta }, i) => {
                  const { icon: Icon, color, badge } = KIND[kind];
                  return (
                    <li
                      key={name}
                      style={{ animationDelay: `${i * 50}ms` }}
                      className={cn("anim-rise flex items-center gap-2 rounded-lg bg-white px-2 py-1.5 sm:gap-3 sm:px-3 sm:py-2", filter === "trash" && "opacity-90")}
                    >
                      <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white sm:h-8 sm:w-8" style={{ backgroundColor: color }}>
                        <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[9px] font-semibold sm:text-xs">{name}</span>
                        <span className="block text-[8px] text-[#555b60] sm:text-[10px]">{meta}</span>
                      </span>
                      {filter === "trash" ? (
                        <span aria-hidden className="flex items-center gap-1 rounded-md bg-[#266569] px-1.5 py-0.5 text-[8px] font-bold text-white sm:text-[10px]">
                          <RotateCcw className="h-2.5 w-2.5 sm:h-3 sm:w-3" /> Restore
                        </span>
                      ) : (
                        <span aria-hidden className="rounded-md bg-[#FBF6F3] px-1.5 py-0.5 text-[8px] font-bold text-[#266569] sm:text-[10px]">{badge}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </div>
      {/* Base: the hinge, the deck and its thumb notch. */}
      <div aria-hidden className="relative -mx-[7%] h-3 rounded-b-[1.2rem] bg-gradient-to-b from-[#f3f4f6] via-[#dfe3e8] to-[#aab1ba] sm:h-4">
        <span className="absolute left-1/2 top-0 h-1.5 w-1/5 -translate-x-1/2 rounded-b-lg bg-[#9ca3af]" />
      </div>
    </div>
  );
}
