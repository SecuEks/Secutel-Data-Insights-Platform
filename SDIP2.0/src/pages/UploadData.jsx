// // @ts-nocheck
// import React, { useRef, useState } from "react";
// import { useQuery, useQueryClient } from "@tanstack/react-query";
// import {
//   UploadCloud,
//   FileSpreadsheet,
//   FileJson,
//   FileText,
//   X,
//   CheckCircle2,
//   AlertTriangle,
//   Loader2,
//   Database,
//   ArrowRight,
//   RotateCcw,
// } from "lucide-react";

// import PageHeader from "@/components/sdip/PageHeader";
// import { Button } from "@/components/ui/button";
// import { Input } from "@/components/ui/input";
// import { Label } from "@/components/ui/label";
// import { Textarea } from "@/components/ui/textarea";
// import { useToast } from "@/components/ui/use-toast";
// import { apiRequest } from "@/api/apiClient";

// const ACCEPTED = [".csv", ".xlsx", ".xls", ".json"];
// const MAX_SIZE = 25 * 1024 * 1024;

// function fileIcon(type) {
//   if (type === "json") return FileJson;
//   if (type === "csv") return FileText;
//   return FileSpreadsheet;
// }

// function detectType(name) {
//   const ext = name.split(".").pop()?.toLowerCase();
//   if (ext === "json") return "json";
//   if (ext === "csv") return "csv";
//   if (ext === "xlsx") return "xlsx";
//   if (ext === "xls") return "xls";
//   return null;
// }

// function formatBytes(bytes) {
//   if (!bytes) return "0 B";
//   if (bytes < 1024) return `${bytes} B`;
//   if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
//   return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
// }

// export default function UploadData() {
//   const { toast } = useToast();
//   const qc = useQueryClient();

//   const [files, setFiles] = useState([]);
//   const [fileCurrent, setFileCurrent] = useState(null);
//   const [filePrevious, setFilePrevious] = useState(null);

//   const [datasetName, setDatasetName] = useState("");
//   const [datasetDesc, setDatasetDesc] = useState("");
//   const [existingDataset, setExistingDataset] = useState("");

//   const [busy, setBusy] = useState(false);
//   const [progress, setProgress] = useState({});
//   const [phase, setPhase] = useState("select");
//   const [uploads, setUploads] = useState([]);
//   const [results, setResults] = useState(null);

//   const inputRef = useRef(null);

//   const isConfigErrors = existingDataset === "ds-configuration-errors";

//   const { data: datasetsResponse, isLoading: dsLoading, isError: dsError } = useQuery({
//     queryKey: ["datasets"],
//     queryFn: () => apiRequest("/api/datasets"),
//   });

//   const datasets = datasetsResponse?.data ?? [];

//   const resetAll = () => {
//     setFiles([]);
//     setFileCurrent(null);
//     setFilePrevious(null);
//     setDatasetName("");
//     setDatasetDesc("");
//     setExistingDataset("");
//     setProgress({});
//     setPhase("select");
//     setUploads([]);
//     setResults(null);
//     if (inputRef.current) inputRef.current.value = "";
//   };

//   const handleSelect = (selected) => {
//     if (!selected) return;
//     const valid = [];
//     const rejected = [];

//     Array.from(selected).forEach((file) => {
//       const type = detectType(file.name);
//       if (!type) return rejected.push(`${file.name}: unsupported format`);
//       if (file.size > MAX_SIZE) return rejected.push(`${file.name}: exceeds 25MB limit`);
//       if (file.size === 0) return rejected.push(`${file.name}: empty file`);
//       valid.push({ file, type, name: file.name, size: file.size });
//     });

//     if (rejected.length) {
//       toast({ variant: "destructive", title: "Some files rejected", description: rejected.join("; ") });
//     }

//     setFiles((prev) => {
//       const existingNames = new Set(prev.map((item) => item.name.toLowerCase()));
//       return [...prev, ...valid.filter((item) => !existingNames.has(item.name.toLowerCase()))];
//     });

//     if (inputRef.current) inputRef.current.value = "";
//   };

//   const removeFile = (index) => {
//     setFiles((prev) => prev.filter((_, i) => i !== index));
//   };

//   const handleAnalyze = async () => {
//     const filesToUpload = isConfigErrors 
//       ? [fileCurrent, filePrevious].filter(Boolean) 
//       : files.map(f => f.file);

//     if (filesToUpload.length === 0) {
//       toast({ variant: "destructive", title: "No files selected" });
//       return;
//     }

//     if (isConfigErrors && (!fileCurrent || !filePrevious)) {
//       toast({ variant: "destructive", title: "Please select both Current and Previous week files" });
//       return;
//     }

//     if (!datasetName.trim() && !existingDataset) {
//       toast({ variant: "destructive", title: "Dataset required" });
//       return;
//     }

//     setBusy(true);
//     setResults(null);
//     setProgress({});

//     try {
//       let targetDatasetId = existingDataset || null;

//       if (!targetDatasetId) {
//         setProgress({ dataset: { status: "creating", progress: 10 } });
//         const created = await apiRequest("/api/datasets", {
//           method: "POST",
//           body: JSON.stringify({ name: datasetName.trim(), description: datasetDesc.trim() || null }),
//         });
//         targetDatasetId = created?.data?.id;
//         if (!targetDatasetId) throw new Error("Server did not return dataset ID.");
//       }

//       const uploadedFiles = [];
//       const failedFiles = [];

//       for (let index = 0; index < filesToUpload.length; index += 1) {
//         const fileObj = filesToUpload[index];
//         const itemName = fileObj.name;

//         setProgress((current) => ({ ...current, [itemName]: { status: "uploading", progress: 50 } }));

//         try {
//           const formData = new FormData();
//           const formData = new FormData();
//           formData.append("file", f);
//           formData.append("dataset_id", targetDatasetId);
//           formData.append("filename", customName); // <-- critical
//           formData.append("file", fileObj);
//           formData.append("dataset_id", targetDatasetId);

//           const response = await apiRequest("/api/data/upload", { method: "POST", body: formData });

//           if (!response?.data?.id) throw new Error(`No upload record for ${itemName}.`);
          
//           uploadedFiles.push({ ...response.data, original_name: itemName });
//           setProgress((current) => ({ ...current, [itemName]: { status: "uploaded", progress: 100 } }));
//         } catch (error) {
//           failedFiles.push({ name: itemName, error: error.message || "Upload failed" });
//           setProgress((current) => ({ ...current, [itemName]: { status: "failed", progress: 0 } }));
//         }
//       }

//       await qc.invalidateQueries({ queryKey: ["datasets"] });
//       await qc.invalidateQueries({ queryKey: ["data-files"] });

//       setUploads(uploadedFiles);
//       setFiles([]);
//       setFileCurrent(null);
//       setFilePrevious(null);
//       setProgress({});

//       if (uploadedFiles.length > 0) setPhase("review");

//       setResults({
//         dataset_id: targetDatasetId,
//         uploaded: uploadedFiles,
//         failed: failedFiles,
//         uploaded_count: uploadedFiles.length,
//         failed_count: failedFiles.length,
//       });

//       if (failedFiles.length > 0 && uploadedFiles.length === 0) {
//         toast({ variant: "destructive", title: "Upload failed", description: "None of the files could be uploaded." });
//       } else if (failedFiles.length > 0) {
//         toast({ variant: "destructive", title: "Upload completed with errors", description: `${uploadedFiles.length} uploaded, ${failedFiles.length} failed.` });
//       } else {
//         toast({ title: "Files uploaded successfully", description: `${uploadedFiles.length} file(s) uploaded.` });
//       }
//     } catch (error) {
//       toast({ variant: "destructive", title: "Upload failed", description: error.message });
//     } finally {
//       setBusy(false);
//     }
//   };

//   const datasetLabel = datasets.find((d) => d.id === (existingDataset || results?.dataset_id))?.name || datasetName || "dataset";

//   return (
//     <div className="space-y-6">
//       <PageHeader
//         title="Upload Data"
//         description="Upload files into SDIP, associate them with a dataset, then prepare them for profiling and processing."
//         actions={phase !== "select" && (
//           <Button variant="outline" onClick={resetAll} disabled={busy}>
//             <RotateCcw className="mr-2 h-4 w-4" /> Start over
//           </Button>
//         )}
//       />

//       {phase === "select" && (
//         <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
//           <div className="space-y-4 lg:col-span-2">
            
//             {/* Two Boxes for Config Errors */}
//             {isConfigErrors ? (
//               <div className="grid gap-4 sm:grid-cols-2">
//                 <div className="rounded-xl border border-border bg-card p-6">
//                   <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
//                     <UploadCloud className="h-5 w-5 text-primary" />
//                   </div>
//                   <p className="text-sm font-medium text-foreground">Current Week File</p>
//                   <p className="mb-3 text-xs text-muted-foreground">Upload this week's Excel report.</p>
//                   <input
//                     type="file"
//                     accept={ACCEPTED.join(",")}
//                     onChange={(e) => setFileCurrent(e.target.files?.[0] || null)}
//                     className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-primary file:px-3 file:py-1 file:text-xs file:font-medium file:text-primary-foreground"
//                   />
//                 </div>
//                 <div className="rounded-xl border border-border bg-card p-6">
//                   <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-muted">
//                     <UploadCloud className="h-5 w-5 text-muted-foreground" />
//                   </div>
//                   <p className="text-sm font-medium text-foreground">Previous Week File</p>
//                   <p className="mb-3 text-xs text-muted-foreground">Upload last week's Excel report.</p>
//                   <input
//                     type="file"
//                     accept={ACCEPTED.join(",")}
//                     onChange={(e) => setFilePrevious(e.target.files?.[0] || null)}
//                     className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-muted file:px-3 file:py-1 file:text-xs file:font-medium file:text-foreground"
//                   />
//                 </div>
//               </div>
//             ) : (
//               // Standard Drag and Drop for normal datasets
//               <>
//                 <div
//                   onDragOver={(e) => e.preventDefault()}
//                   onDrop={(e) => { e.preventDefault(); handleSelect(e.dataTransfer.files); }}
//                   onClick={() => inputRef.current?.click()}
//                   className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-card px-6 py-12 text-center transition-colors hover:border-primary/50 hover:bg-accent/30"
//                 >
//                   <input ref={inputRef} type="file" multiple accept={ACCEPTED.join(",")} className="hidden" onChange={(e) => handleSelect(e.target.files)} />
//                   <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
//                     <UploadCloud className="h-7 w-7 text-primary" />
//                   </div>
//                   <p className="text-sm font-medium text-foreground">Drop files here or click to browse</p>
//                   <p className="mt-1 text-xs text-muted-foreground">CSV, XLSX, XLS, JSON · up to 25MB each</p>
//                 </div>

//                 {files.length > 0 && (
//                   <div className="space-y-2">
//                     {files.map((item, index) => {
//                       const Icon = fileIcon(item.type);
//                       const status = progress[item.name];
//                       return (
//                         <div key={`${item.name}-${index}`} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
//                           <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted">
//                             <Icon className="h-4 w-4 text-muted-foreground" />
//                           </div>
//                           <div className="min-w-0 flex-1">
//                             <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
//                             <p className="text-xs text-muted-foreground">{formatBytes(item.size)}</p>
//                           </div>
//                           {!busy && (
//                             <button type="button" onClick={() => removeFile(index)} className="rounded p-1 text-muted-foreground hover:bg-accent">
//                               <X className="h-4 w-4" />
//                             </button>
//                           )}
//                         </div>
//                       );
//                     })}
//                   </div>
//                 )}
//               </>
//             )}
//           </div>

//           <div className="space-y-4">
//             <div className="rounded-xl border border-border bg-card p-5">
//               <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
//                 <Database className="h-4 w-4" /> Target Dataset
//               </h3>
//               <div className="space-y-4">
//                 <div>
//                   <Label className="text-xs">Add to existing dataset</Label>
//                   <select
//                     value={existingDataset}
//                     disabled={busy || dsLoading}
//                     onChange={(e) => { setExistingDataset(e.target.value); setDatasetName(""); }}
//                     className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
//                   >
//                     <option value="">— Create new —</option>
//                     {datasets.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
//                   </select>
//                 </div>
//                 {!existingDataset && (
//                   <>
//                     <div>
//                       <Label className="text-xs">Dataset name *</Label>
//                       <Input value={datasetName} disabled={busy} onChange={(e) => setDatasetName(e.target.value)} placeholder="e.g. Config Errors - Oct 2026" className="mt-1" />
//                     </div>
//                     <div>
//                       <Label className="text-xs">Description</Label>
//                       <Textarea value={datasetDesc} disabled={busy} onChange={(e) => setDatasetDesc(e.target.value)} placeholder="Optional" className="mt-1" rows={2} />
//                     </div>
//                   </>
//                 )}
//               </div>
//             </div>

//             <Button onClick={handleAnalyze} disabled={busy || (isConfigErrors ? (!fileCurrent || !filePrevious) : files.length === 0) || (!existingDataset && !datasetName.trim())} className="w-full">
//               {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Uploading…</> : <><ArrowRight className="mr-2 h-4 w-4" /> Upload Files</>}
//             </Button>
//           </div>
//         </div>
//       )}

//       {phase === "review" && (
//         <div className="space-y-4">
//           <div className="flex flex-wrap items-center justify-between gap-2">
//             <div>
//               <p className="text-sm text-muted-foreground">Files uploaded to <span className="font-medium text-foreground">{datasetLabel}</span></p>
//             </div>
//             <Button variant="outline" onClick={resetAll} disabled={busy}>
//               <UploadCloud className="mr-2 h-4 w-4" /> Upload more
//             </Button>
//           </div>
//           <div className="space-y-3">
//             {uploads.map((upload, index) => (
//               <div key={upload.id || index} className="rounded-xl border border-border bg-card p-4">
//                 <div className="flex items-center gap-3">
//                   <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
//                     <FileSpreadsheet className="h-5 w-5 text-muted-foreground" />
//                   </div>
//                   <div className="min-w-0 flex-1">
//                     <p className="truncate text-sm font-medium text-foreground">{upload.filename || upload.original_name}</p>
//                     <p className="text-xs text-muted-foreground">{formatBytes(upload.file_size || 0)} · {upload.file_type?.toUpperCase()}</p>
//                   </div>
//                   <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
//                     <CheckCircle2 className="h-4 w-4" /> Uploaded
//                   </div>
//                 </div>
//               </div>
//             ))}
//           </div>
//         </div>
//       )}
//     </div>
//   );
// }

// @ts-nocheck
import React, { useEffect, useState } from "react";
import { UploadCloud, Loader2, CheckCircle2, XCircle } from "lucide-react";
import PageHeader from "@/components/sdip/PageHeader";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import { apiRequest } from "@/api/apiClient";
import { Link } from "react-router-dom";

function formatNumber(n) {
  if (n === null || n === undefined) return "—";
  return Number(n).toLocaleString("en-ZA");
}

function getWeekNumber(d) {
  d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

export default function UploadData() {
  const { toast } = useToast();
  const [datasets, setDatasets] = useState([]);
  const [datasetId, setDatasetId] = useState("");
  const [file, setFile] = useState(null);
  const [fileCurrent, setFileCurrent] = useState(null);
  const [filePrevious, setFilePrevious] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);

  const isConfigErrors = datasetId === "ds-configuration-errors";

  useEffect(() => {
    apiRequest("/api/datasets")
      .then((res) => setDatasets(res?.data ?? []))
      .catch(() => toast({ variant: "destructive", title: "Could not load datasets" }));
  }, [toast]);

  const uploadOne = async (f, customName) => {
    const fd = new FormData();
    fd.append("dataset_id", datasetId);
    fd.append("filename", customName); // <-- send BEFORE file so backend sees it first
    fd.append("file", f);

    const res = await apiRequest("/api/data/upload", {
      method: "POST",
      body: fd,
    });
    return res;
  };

  const handleUpload = async () => {
    if (!datasetId) return toast({ variant: "destructive", title: "Select a dataset" });
    if (isConfigErrors && (!fileCurrent || !filePrevious)) {
      return toast({ variant: "destructive", title: "Both files are required" });
    }
    if (!isConfigErrors && !file) {
      return toast({ variant: "destructive", title: "Choose a file" });
    }

    setUploading(true);
    setResult(null);

    try {
      const dsName = (datasets.find(d => d.id === datasetId)?.name || "Report").replace(/\s+/g, "_");
      const weekNum = getWeekNumber(new Date());
      const year = new Date().getFullYear();

      let lastResult = null;

      if (isConfigErrors) {
        const curName = `${dsName}_${year}_W${weekNum}_Current.csv`;
        const prevName = `${dsName}_${year}_W${weekNum - 1}_Previous.csv`;
        lastResult = await uploadOne(fileCurrent, curName);
        await uploadOne(filePrevious, prevName);
        setFileCurrent(null);
        setFilePrevious(null);
      } else {
        const newName = `${dsName}_${year}_W${weekNum}.csv`;
        lastResult = await uploadOne(file, newName);
        setFile(null);
      }

      setResult({ ...lastResult.data, ingest: lastResult.ingest });
      toast({
        title: "Upload complete",
        description: "Your file is private to you for 30 minutes, then visible to the team.",
      });
    } catch (err) {
      toast({ variant: "destructive", title: "Upload failed", description: err.message });
    } finally {
      setUploading(false);
    }
  };

  const processed = result?.status === "PROCESSED";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Upload Data"
        description="Files you upload are private to you for 30 minutes, then become visible to the team."
      />

      <div className="space-y-5 rounded-xl border border-border bg-card p-6">
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">
            Dataset <span className="text-destructive">*</span>
          </label>
          <select
            value={datasetId}
            onChange={(e) => setDatasetId(e.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
          >
            <option value="">Select a dataset…</option>
            {datasets.map((d) => (
              <option key={d.id} value={d.id}>{d.name || d.id}</option>
            ))}
          </select>
          {datasets.length === 0 ? (
            <p role="status" className="mt-2 text-sm text-muted-foreground">
              No datasets are configured yet. Create a dataset and define its expected columns in{" "}
              <Link to="/settings" className="font-medium text-primary underline underline-offset-2">Settings</Link>
              {" "}before uploading.
            </p>
          ) : null}
        </div>

        {isConfigErrors ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">Current Week File *</label>
              <input
                type="file"
                onChange={(e) => setFileCurrent(e.target.files?.[0] || null)}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-primary file:px-3 file:py-1 file:text-xs file:font-medium file:text-primary-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">Previous Week File *</label>
              <input
                type="file"
                onChange={(e) => setFilePrevious(e.target.files?.[0] || null)}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-primary file:px-3 file:py-1 file:text-xs file:font-medium file:text-primary-foreground"
              />
            </div>
          </div>
        ) : (
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">File *</label>
            <input
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-primary file:px-3 file:py-1 file:text-xs file:font-medium file:text-primary-foreground"
            />
            <p className="mt-1 text-xs text-muted-foreground">CSV, XLSX, XLS, JSON · Max 25 MB</p>
          </div>
        )}

        <Button onClick={handleUpload} disabled={uploading || !datasetId}>
          {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
          {uploading ? "Processing…" : "Upload"}
        </Button>

        {result && (
          <div className={`rounded-lg border p-4 text-sm ${processed ? "border-emerald-200 bg-emerald-50 dark:border-emerald-500/20 dark:bg-emerald-500/5" : "border-amber-200 bg-amber-50 dark:border-amber-500/20 dark:bg-amber-500/5"}`}>
            <div className="flex items-center gap-2 mb-2">
              {processed ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <XCircle className="h-5 w-5 text-amber-600" />}
              <span className="font-medium text-foreground">{processed ? "Upload successful" : "Upload incomplete"}</span>
            </div>
            <div className="text-xs text-muted-foreground">Filename: <span className="font-medium text-foreground">{result.filename}</span></div>
            <div className="text-xs text-muted-foreground">Records: <span className="font-medium text-foreground">{formatNumber(result.record_count)}</span></div>
            <div className="text-xs text-muted-foreground mt-1">🔒 Visible only to you for 30 minutes</div>
            {result.ingest?.warnings?.length ? (
              <ul role="alert" className="mt-2 list-disc space-y-1 pl-5 text-xs text-destructive">
                {result.ingest.warnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}
              </ul>
            ) : null}
            {result.error_message ? <p role="alert" className="mt-2 text-xs text-destructive">{result.error_message}</p> : null}
          </div>
        )}
      </div>
    </div>
  );
}