"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Upload } from "lucide-react";
import { useAdminApi } from "@/hooks/useAdminApi";
import { isMediaResult } from "@/lib/media-result";

interface ImageUploadFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (url: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
  folder?: string;
  previewClassName?: string;
}

export default function ImageUploadField({
  id,
  label,
  value,
  onChange,
  onUploadingChange,
  folder = "featured",
  previewClassName = "h-32 w-full rounded-md border object-cover",
}: ImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  const uploadBusy = useRef(false);
  const uploadController = useRef<AbortController | null>(null);
  const currentValue = useRef(value);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const { apiFetch } = useAdminApi();

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; uploadController.current?.abort(); };
  }, []);

  useEffect(() => { currentValue.current = value; }, [value]);

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file || uploadBusy.current) return;
      const input = e.currentTarget;
      const valueBeforeUpload = currentValue.current;
      uploadBusy.current = true;
      const controller = new AbortController();
      uploadController.current = controller;
      setError("");
      setUploading(true);
      onUploadingChange?.(true);
      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("folder", folder);
        const { data, error: uploadError, cancelled } = await apiFetch<{ url: unknown; key: unknown }>("/api/admin/media", { method: "POST", body: fd, signal: controller.signal });
        if (!mounted.current) return;
        if (cancelled) return;
        if (uploadError) setError(uploadError);
        else if (isMediaResult(data)) {
          if (currentValue.current === valueBeforeUpload) { currentValue.current = data.url; onChange(data.url); }
          else setError("Image changed while the upload was running. Use the uploaded file from the media library.");
        } else setError("Invalid response from server.");
      } catch {
        if (mounted.current) setError("Image upload failed. Please try again.");
      } finally {
        if (mounted.current) {
          setUploading(false);
          onUploadingChange?.(false);
        }
        uploadBusy.current = false;
        uploadController.current = null;
        input.value = "";
      }
    },
    [apiFetch, folder, onChange, onUploadingChange]
  );

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          name={id}
          value={value}
          onChange={(e) => { currentValue.current = e.target.value; onChange(e.target.value); }}
          placeholder="https://..."
          className="flex-1"
          disabled={uploading}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0"
          aria-label={`Upload ${label.toLowerCase()}`}
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
        >
          <Upload className="h-4 w-4" />
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>
      {uploading && <p className="text-muted-foreground text-xs" role="status">Uploading image…</p>}
      {error && <p className="text-destructive text-xs" role="alert">{error}</p>}
      {value && (
        <Image
          src={value}
          alt="Preview"
          className={`mt-2 ${previewClassName}`}
          width={200}
          height={200}
          style={{ width: "auto", height: "auto" }}
          unoptimized
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = "none";
          }}
        />
      )}
    </div>
  );
}
