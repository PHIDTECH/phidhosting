"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImageIcon, Upload, Trash2, CheckCircle, AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function BrandingCard({ initialLogo }: { initialLogo: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [logo, setLogo] = useState(initialLogo);
  const [preview, setPreview] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setError("");
    setDone(false);
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) {
      setError("File too large — max 2 MB");
      return;
    }
    setFile(f);
    const reader = new FileReader();
    reader.onload = () => setPreview(reader.result as string);
    reader.readAsDataURL(f);
  }

  async function upload() {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/branding", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Upload failed");
      setLogo(j.url);
      setPreview(null);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      setDone(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/branding", { method: "DELETE" });
      if (!res.ok) throw new Error("Remove failed");
      setLogo("");
      setPreview(null);
      setFile(null);
      router.refresh();
    } catch {
      setError("Failed to remove logo");
    } finally {
      setBusy(false);
    }
  }

  const shown = preview || logo;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <ImageIcon className="h-4 w-4 text-brand-600" /> Site Branding
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-slate-500">
          Upload your logo — it appears in the header on the homepage and every public page,
          plus the footer and favicon. PNG, JPG, WebP or SVG, max 2 MB.
        </p>

        <div className="flex items-center gap-4">
          <div className="flex h-16 w-40 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-2">
            {shown ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shown} alt="Site logo" className="max-h-14 max-w-full object-contain" />
            ) : (
              <span className="text-xs text-slate-400">No logo</span>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => inputRef.current?.click()}
                disabled={busy}
              >
                <Upload className="mr-1.5 h-3.5 w-3.5" />
                Choose image
              </Button>
              {file && (
                <Button type="button" size="sm" onClick={upload} disabled={busy}>
                  {busy ? "Uploading…" : "Upload"}
                </Button>
              )}
              {logo && !file && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={remove}
                  disabled={busy}
                  className="text-red-600 hover:text-red-700"
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Remove
                </Button>
              )}
            </div>
            {file && (
              <p className="text-xs text-slate-500">
                {file.name} ({Math.round(file.size / 1024)} KB) — click Upload to apply
              </p>
            )}
            {done && !file && (
              <p className="flex items-center gap-1 text-xs text-green-600">
                <CheckCircle className="h-3.5 w-3.5" /> Logo live on the site
              </p>
            )}
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon"
          className="hidden"
          onChange={pick}
        />

        {error && (
          <p className="flex items-center gap-1.5 text-xs text-red-600">
            <AlertTriangle className="h-3.5 w-3.5" /> {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
