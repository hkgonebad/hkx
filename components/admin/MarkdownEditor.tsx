"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { sanitizeHtml } from "@/lib/html";
import { useAdminApi } from "@/hooks/useAdminApi";
import { isMediaResult } from "@/lib/media-result";
import {
  Bold,
  Italic,
  Heading1,
  Heading2,
  Heading3,
  Quote,
  Code,
  Braces,
  Link2,
  ImageIcon,
  List,
  ListOrdered,
  Minus,
  Upload,
  Loader2,
} from "lucide-react";

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minHeight?: number;
  format?: "markdown" | "html";
  onConvertToMarkdown?: () => void;
  onUploadingChange?: (uploading: boolean) => void;
}

type ToolbarItem =
  | { icon: React.ElementType; insert?: [string, string, string]; title: string }
  | { separator: string };

const toolbarItems: ToolbarItem[] = [
  {
    icon: Heading1,
    insert: ["# ", "\n", "Heading 1"],
    title: "Heading 1",
  },
  {
    icon: Heading2,
    insert: ["## ", "\n", "Heading 2"],
    title: "Heading 2",
  },
  {
    icon: Heading3,
    insert: ["### ", "\n", "Heading 3"],
    title: "Heading 3",
  },
  { separator: "after-headings" },
  {
    icon: Bold,
    insert: ["**", "**", "bold text"],
    title: "Bold (Ctrl+B)",
  },
  {
    icon: Italic,
    insert: ["*", "*", "italic text"],
    title: "Italic (Ctrl+I)",
  },
  { separator: "after-text-style" },
  {
    icon: Quote,
    insert: ["> ", "\n", "quote"],
    title: "Blockquote",
  },
  {
    icon: Code,
    insert: ["`", "`", "code"],
    title: "Inline Code",
  },
  {
    icon: Braces,
    insert: ["```\n", "\n```\n", "code block"],
    title: "Code Block",
  },
  { separator: "after-code" },
  {
    icon: Link2,
    insert: ["[", "](url)", "link text"],
    title: "Link (Ctrl+K)",
  },
  {
    icon: ImageIcon,
    insert: ["![", "](url)", "alt text"],
    title: "Image",
  },
  {
    icon: Upload,
    title: "Upload Image",
  },
  { separator: "after-upload" },
  {
    icon: List,
    insert: ["- ", "\n", "list item"],
    title: "Bullet List",
  },
  {
    icon: ListOrdered,
    insert: ["1. ", "\n", "list item"],
    title: "Numbered List",
  },
  {
    icon: Minus,
    insert: ["\n---\n", "", ""],
    title: "Horizontal Rule",
  },
];

export default function MarkdownEditor({
  value,
  onChange,
  placeholder = "Write your content in Markdown...",
  minHeight = 400,
  format = "markdown",
  onConvertToMarkdown,
  onUploadingChange,
}: MarkdownEditorProps) {
  const [activeTab, setActiveTab] = useState("write");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const contentRef = useRef(value);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  const uploadBusy = useRef(false);
  const uploadController = useRef<AbortController | null>(null);
  const { apiFetch } = useAdminApi();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; uploadController.current?.abort(); };
  }, []);

  useEffect(() => { contentRef.current = value; }, [value]);

  const insertAtCursor = useCallback(
    (before: string, after: string, placeholder: string) => {
      const textarea = textareaRef.current;
      if (!textarea) return;

      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const selected = value.slice(start, end);
      const text = selected || placeholder;

      const newValue =
        value.slice(0, start) + before + text + after + value.slice(end);
      onChange(newValue);

      requestAnimationFrame(() => {
        textarea.focus();
        if (selected) {
          const pos = start + before.length + text.length + after.length;
          textarea.setSelectionRange(pos, pos);
        } else {
          textarea.setSelectionRange(
            start + before.length,
            start + before.length + text.length
          );
        }
      });
    },
    [value, onChange]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      insertAtCursor("  ", "", "");
    }
    if (e.ctrlKey || e.metaKey) {
      if (e.key === "b") {
        e.preventDefault();
        insertAtCursor("**", "**", "bold text");
      }
      if (e.key === "i") {
        e.preventDefault();
        insertAtCursor("*", "*", "italic text");
      }
      if (e.key === "k") {
        e.preventDefault();
        insertAtCursor("[", "](url)", "link text");
      }
    }
  };

  const handleImageUpload = useCallback(async () => {
    fileInputRef.current?.click();
  }, []);

  const onFileSelected = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file || uploadBusy.current) return;
      uploadBusy.current = true;
      const controller = new AbortController();
      uploadController.current = controller;
      setUploading(true);
      setUploadError(null);
      onUploadingChange?.(true);
      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("folder", "uploads");

        const { data, error, cancelled } = await apiFetch<{ url: unknown; key: unknown }>("/api/admin/media", {
          method: "POST",
          body: formData,
          signal: controller.signal,
        });
        if (!mounted.current) return;
        if (cancelled) return;
        if (error) setUploadError(error);
        else if (isMediaResult(data)) {
          const textarea = textareaRef.current;
          const current = contentRef.current;
          const focused = textarea && document.activeElement === textarea;
          const start = focused ? textarea.selectionStart : current.length;
          const end = focused ? textarea.selectionEnd : current.length;
          const insertion = `![Uploaded image](<${data.url}>)\n`;
          const next = current.slice(0, start) + insertion + current.slice(end);
          contentRef.current = next;
          onChange(next);
        } else setUploadError("Invalid response from server.");
      } catch {
        if (mounted.current) setUploadError("Image upload failed. Please try again.");
      } finally {
        if (mounted.current) {
          setUploading(false);
          onUploadingChange?.(false);
        }
        uploadBusy.current = false;
        uploadController.current = null;
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    },
    [apiFetch, onChange, onUploadingChange]
  );

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
      <div className="bg-muted/50 flex items-center justify-between rounded-t-lg border px-1">
        <TabsList className="h-10 bg-transparent">
          <TabsTrigger
            value="write"
            className="data-[state=active]:bg-background text-xs"
          >
            Write
          </TabsTrigger>
          <TabsTrigger
            value="preview"
            className="data-[state=active]:bg-background text-xs"
          >
            Preview
          </TabsTrigger>
        </TabsList>
        <div className="flex items-center gap-2 pr-2">
          <span className="text-muted-foreground text-[10px]">
            {format === "html" ? "Editing saved HTML directly" : "Markdown supported"}
          </span>
          {format === "html" && onConvertToMarkdown && (
            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={onConvertToMarkdown}>
              Convert to Markdown
            </Button>
          )}
        </div>
      </div>

      <TabsContent value="write" className="mt-0">
        {format === "markdown" && <div className="bg-muted/30 flex items-center gap-0.5 border-x px-2 py-1">
          {toolbarItems.map((item) => {
            if ("separator" in item)
              return (
                <Separator
                  key={item.separator}
                  orientation="vertical"
                  className="mx-1 h-5"
                />
              );
            const Icon = item.icon;
            const isUploadBtn = !item.insert;
            return (
              // Toolbar actions and separators are a fixed, non-reorderable list.
              <Button
                key={item.title}
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0"
                onClick={() => item.insert ? insertAtCursor(...item.insert) : void handleImageUpload()}
                title={item.title}
                type="button"
                disabled={isUploadBtn && uploading}
              >
                {isUploadBtn && uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Icon className="h-3.5 w-3.5" />
                )}
              </Button>
            );
          })}
        </div>}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={onFileSelected}
        />

        {uploadError && <p role="alert" className="text-destructive px-2 py-1 text-sm">{uploadError}</p>}

        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => { contentRef.current = e.target.value; onChange(e.target.value); }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="border-input bg-background focus-visible:ring-ring w-full resize-y rounded-b-lg border border-t-0 px-4 py-3 font-mono text-sm focus-visible:ring-2 focus-visible:outline-none"
          style={{ minHeight }}
        />
      </TabsContent>

      <TabsContent value="preview" className="mt-0">
        <div
          className="prose prose-neutral dark:prose-invert max-w-none overflow-auto rounded-b-lg border border-t-0 px-6 py-4"
          style={{ minHeight }}
        >
          {format === "html" && value ? (
            <>
              {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Preview renders HTML only after DOMPurify sanitizes the saved value. */}
              <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(value) }} />
            </>
          ) : value ? (
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{value}</ReactMarkdown>
          ) : (
            <p className="text-muted-foreground italic">Nothing to preview</p>
          )}
        </div>
      </TabsContent>
    </Tabs>
  );
}
