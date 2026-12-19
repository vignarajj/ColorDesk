import { useRef, useState } from "react";
import type { BrandExtraction } from "../components/ExtractView";

// Keep drafts and in-flight requests across tab changes, without writing pasted CSS to disk.
export function useExtractionSession() {
  const requestId = useRef(0);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BrandExtraction | null>(null);
  // The saved template on screen, if the result was opened from the list rather than extracted.
  const [openedTemplateId, setOpenedTemplateId] = useState<number | null>(null);

  return {
    requestId, input, setInput, loading, setLoading, error, setError,
    result, setResult, openedTemplateId, setOpenedTemplateId,
  };
}
