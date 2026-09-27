// @ts-nocheck

import React, { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  UploadCloud,
  FileSpreadsheet,
  FileJson,
  FileText,
  X,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Database,
  ArrowRight,
  RotateCcw,
} from "lucide-react";

import PageHeader from "@/components/sdip/PageHeader";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/use-toast";

import { apiRequest } from "@/api/apiClient";

const ACCEPTED = [".csv", ".xlsx", ".xls", ".json"];
const MAX_SIZE = 25 * 1024 * 1024;

function fileIcon(type) {
  if (type === "json") return FileJson;
  if (type === "csv") return FileText;
  return FileSpreadsheet;
}

function detectType(name) {
  const ext = name.split(".").pop()?.toLowerCase();

  if (ext === "json") return "json";
  if (ext === "csv") return "csv";
  if (ext === "xlsx") return "xlsx";
  if (ext === "xls") return "xls";

  return null;
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";

  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function UploadData() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [files, setFiles] = useState([]);

  const [datasetName, setDatasetName] = useState("");
  const [datasetDesc, setDatasetDesc] = useState("");
  const [existingDataset, setExistingDataset] = useState("");

  const [busy, setBusy] = useState(false);

  const [progress, setProgress] = useState({});

  const [phase, setPhase] = useState("select");
  // select | review | done

  const [datasetId, setDatasetId] = useState(null);

  const [uploads, setUploads] = useState([]);

  const [results, setResults] = useState(null);

  const inputRef = useRef(null);

  /*
   * --------------------------------------------------------------------------
   * DATASETS
   * --------------------------------------------------------------------------
   *
   * This now talks directly to the local SDIP backend.
   *
   * GET /api/datasets
   */
  const {
    data: datasetsResponse,
    isLoading: dsLoading,
    isError: dsError,
  } = useQuery({
    queryKey: ["datasets"],
    queryFn: () => apiRequest("/api/datasets"),
  });

  const datasets = datasetsResponse?.data ?? [];

  /*
   * --------------------------------------------------------------------------
   * RESET
   * --------------------------------------------------------------------------
   */

  const resetAll = () => {
    setFiles([]);
    setDatasetName("");
    setDatasetDesc("");
    setExistingDataset("");
    setProgress({});
    setPhase("select");
    setDatasetId(null);
    setUploads([]);
    setResults(null);

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  /*
   * --------------------------------------------------------------------------
   * FILE SELECTION
   * --------------------------------------------------------------------------
   */

  const handleSelect = (selected) => {
    if (!selected) return;

    const valid = [];
    const rejected = [];

    Array.from(selected).forEach((file) => {
      const type = detectType(file.name);

      if (!type) {
        rejected.push(`${file.name}: unsupported format`);
        return;
      }

      if (file.size > MAX_SIZE) {
        rejected.push(`${file.name}: exceeds 25MB limit`);
        return;
      }

      if (file.size === 0) {
        rejected.push(`${file.name}: empty file`);
        return;
      }

      valid.push({
        file,
        type,
        name: file.name,
        size: file.size,
      });
    });

    if (rejected.length) {
      toast({
        variant: "destructive",
        title: "Some files rejected",
        description: rejected.join("; "),
      });
    }

    setFiles((previous) => {
      const existingNames = new Set(
        previous.map((item) => item.name.toLowerCase()),
      );

      const uniqueNewFiles = valid.filter(
        (item) => !existingNames.has(item.name.toLowerCase()),
      );

      return [...previous, ...uniqueNewFiles];
    });

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  const removeFile = (index) => {
    setFiles((previous) =>
      previous.filter((_, currentIndex) => currentIndex !== index),
    );
  };

  /*
   * --------------------------------------------------------------------------
   * UPLOAD
   * --------------------------------------------------------------------------
   *
   * Local SDIP flow:
   *
   * 1. Create dataset if necessary.
   * 2. Upload every selected file.
   * 3. Attach every file to the same dataset.
   * 4. Store metadata in SQLite.
   * 5. Store physical file in data/uploads.
   *
   * The actual VV profiling/normalisation is deliberately NOT faked here.
   * That will be implemented by the local ingestion processor next.
   */

  const handleAnalyze = async () => {
    if (files.length === 0) {
      toast({
        variant: "destructive",
        title: "No files selected",
        description: "Please select at least one file.",
      });

      return;
    }

    if (!datasetName.trim() && !existingDataset) {
      toast({
        variant: "destructive",
        title: "Dataset required",
        description:
          "Select an existing dataset or enter a name for a new dataset.",
      });

      return;
    }

    setBusy(true);
    setResults(null);
    setProgress({});

    try {
      let targetDatasetId = existingDataset || null;

      /*
       * --------------------------------------------------------------
       * Create new dataset
       * --------------------------------------------------------------
       */

      if (!targetDatasetId) {
        setProgress({
          dataset: {
            status: "creating",
            progress: 10,
          },
        });

        const created = await apiRequest("/api/datasets", {
          method: "POST",
          body: JSON.stringify({
            name: datasetName.trim(),
            description: datasetDesc.trim() || null,
          }),
        });

        targetDatasetId = created?.data?.id;

        if (!targetDatasetId) {
          throw new Error(
            "The SDIP server did not return a dataset ID.",
          );
        }
      }

      setDatasetId(targetDatasetId);

      /*
       * --------------------------------------------------------------
       * Upload each file
       * --------------------------------------------------------------
       */

      const uploadedFiles = [];
      const failedFiles = [];

      for (let index = 0; index < files.length; index += 1) {
        const item = files[index];

        setProgress((current) => ({
          ...current,
          [item.name]: {
            status: "uploading",
            progress: 25,
          },
        }));

        try {
          const formData = new FormData();

          formData.append("file", item.file);
          formData.append("dataset_id", targetDatasetId);

          setProgress((current) => ({
            ...current,
            [item.name]: {
              status: "uploading",
              progress: 50,
            },
          }));

          const response = await apiRequest("/api/data/upload", {
            method: "POST",
            body: formData,
          });

          if (!response?.data?.id) {
            throw new Error(
              `The server did not return an upload record for ${item.name}.`,
            );
          }

          uploadedFiles.push({
            ...response.data,
            original_name: item.name,
            type: item.type,
            size: item.size,
          });

          setProgress((current) => ({
            ...current,
            [item.name]: {
              status: "uploaded",
              progress: 100,
            },
          }));
        } catch (error) {
          failedFiles.push({
            name: item.name,
            error:
              error instanceof Error
                ? error.message
                : "Upload failed",
          });

          setProgress((current) => ({
            ...current,
            [item.name]: {
              status: "failed",
              progress: 0,
            },
          }));
        }
      }

      /*
       * --------------------------------------------------------------
       * Refresh dataset list
       * --------------------------------------------------------------
       */

      await qc.invalidateQueries({
        queryKey: ["datasets"],
      });

      await qc.invalidateQueries({
        queryKey: ["data-files"],
      });

      setUploads(uploadedFiles);

      /*
       * We don't call a fake Base44 processFiles endpoint.
       *
       * The next ingestion milestone will take these uploaded files and:
       *
       * CSV/XLSX/XLS/JSON
       *       ↓
       * profile
       *       ↓
       * detect columns
       *       ↓
       * VV mapping
       *       ↓
       * validate
       *       ↓
       * normalize
       *       ↓
       * processed_records
       */

      setFiles([]);
      setProgress({});

      if (uploadedFiles.length > 0) {
        setPhase("review");
      }

      const result = {
        dataset_id: targetDatasetId,
        uploaded: uploadedFiles,
        failed: failedFiles,
        uploaded_count: uploadedFiles.length,
        failed_count: failedFiles.length,
        records_added: 0,
      };

      setResults(result);

      if (failedFiles.length > 0 && uploadedFiles.length === 0) {
        toast({
          variant: "destructive",
          title: "Upload failed",
          description: "None of the selected files could be uploaded.",
        });
      } else if (failedFiles.length > 0) {
        toast({
          variant: "destructive",
          title: "Upload completed with errors",
          description: `${uploadedFiles.length} file(s) uploaded and ${failedFiles.length} failed.`,
        });
      } else {
        toast({
          title: "Files uploaded successfully",
          description: `${uploadedFiles.length} file(s) uploaded to the SDIP dataset.`,
        });
      }
    } catch (error) {
      console.error("SDIP upload failed:", error);

      toast({
        variant: "destructive",
        title: "Upload failed",
        description:
          error instanceof Error
            ? error.message
            : "Something went wrong while uploading the files.",
      });
    } finally {
      setBusy(false);
    }
  };

  /*
   * --------------------------------------------------------------------------
   * DATASET LABEL
   * --------------------------------------------------------------------------
   */

  const datasetLabel =
    datasets.find((dataset) => dataset.id === datasetId)?.name ||
    datasetName ||
    "dataset";

  /*
   * --------------------------------------------------------------------------
   * RENDER
   * --------------------------------------------------------------------------
   */

  return (
    <div className="space-y-6">
      <PageHeader
        title="Upload Data"
        description="Upload files into SDIP, associate them with a dataset, then prepare them for profiling and processing."
        actions={
          phase !== "select" && (
            <Button
              variant="outline"
              onClick={resetAll}
              disabled={busy}
            >
              <RotateCcw className="mr-2 h-4 w-4" />
              Start over
            </Button>
          )
        }
      />

      {/* ------------------------------------------------------------------ */}
      {/* SELECT                                                             */}
      {/* ------------------------------------------------------------------ */}

      {phase === "select" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                handleSelect(event.dataTransfer.files);
              }}
              onClick={() => inputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-card px-6 py-12 text-center transition-colors hover:border-primary/50 hover:bg-accent/30"
            >
              <input
                ref={inputRef}
                type="file"
                multiple
                accept={ACCEPTED.join(",")}
                className="hidden"
                onChange={(event) =>
                  handleSelect(event.target.files)
                }
              />

              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
                <UploadCloud className="h-7 w-7 text-primary" />
              </div>

              <p className="text-sm font-medium text-foreground">
                Drop files here or click to browse
              </p>

              <p className="mt-1 text-xs text-muted-foreground">
                CSV, XLSX, XLS, JSON · up to 25MB each · multiple
                files supported
              </p>
            </div>

            {files.length > 0 && (
              <div className="space-y-2">
                {files.map((item, index) => {
                  const Icon = fileIcon(item.type);
                  const status = progress[item.name];

                  return (
                    <div
                      key={`${item.name}-${index}`}
                      className="flex items-center gap-3 rounded-lg border border-border bg-card p-3"
                    >
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted">
                        <Icon className="h-4 w-4 text-muted-foreground" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          {item.name}
                        </p>

                        <p className="text-xs text-muted-foreground">
                          {formatBytes(item.size)} ·{" "}
                          {item.type.toUpperCase()}
                        </p>
                      </div>

                      {status && (
                        <div className="flex items-center gap-1.5 text-xs">
                          {status.status === "uploading" && (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-500" />
                              Uploading
                            </>
                          )}

                          {status.status === "uploaded" && (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                              Uploaded
                            </>
                          )}

                          {status.status === "failed" && (
                            <>
                              <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                              Failed
                            </>
                          )}
                        </div>
                      )}

                      {!busy && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            removeFile(index);
                          }}
                          className="rounded p-1 text-muted-foreground hover:bg-accent"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ---------------------------------------------------------------- */}
          {/* DATASET                                                          */}
          {/* ---------------------------------------------------------------- */}

          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-card p-5">
              <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
                <Database className="h-4 w-4" />
                Target Dataset
              </h3>

              <div className="space-y-4">
                <div>
                  <Label className="text-xs">
                    Add to existing dataset
                  </Label>

                  <select
                    value={existingDataset}
                    disabled={busy || dsLoading}
                    onChange={(event) => {
                      setExistingDataset(event.target.value);
                      setDatasetName("");
                      setDatasetDesc("");
                    }}
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-3 text-sm"
                  >
                    <option value="">
                      — Create new —
                    </option>

                    {!dsLoading &&
                      datasets.map((dataset) => (
                        <option
                          key={dataset.id}
                          value={dataset.id}
                        >
                          {dataset.name}
                        </option>
                      ))}
                  </select>

                  {dsError && (
                    <p className="mt-1 text-xs text-rose-600">
                      Could not load existing datasets.
                    </p>
                  )}
                </div>

                {!existingDataset && (
                  <>
                    <div>
                      <Label className="text-xs">
                        Dataset name *
                      </Label>

                      <Input
                        value={datasetName}
                        disabled={busy}
                        onChange={(event) =>
                          setDatasetName(event.target.value)
                        }
                        placeholder="e.g. VV Device Inventory"
                        className="mt-1"
                      />
                    </div>

                    <div>
                      <Label className="text-xs">
                        Description
                      </Label>

                      <Textarea
                        value={datasetDesc}
                        disabled={busy}
                        onChange={(event) =>
                          setDatasetDesc(event.target.value)
                        }
                        placeholder="Optional description"
                        className="mt-1"
                        rows={3}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>

            <Button
              onClick={handleAnalyze}
              disabled={busy || files.length === 0}
              className="w-full"
            >
              {busy ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Uploading…
                </>
              ) : (
                <>
                  <ArrowRight className="mr-2 h-4 w-4" />
                  Upload Files
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* REVIEW / UPLOADED FILES                                            */}
      {/* ------------------------------------------------------------------ */}

      {phase === "review" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm text-muted-foreground">
                Files uploaded to{" "}
                <span className="font-medium text-foreground">
                  {datasetLabel}
                </span>
              </p>

              <p className="mt-1 text-xs text-muted-foreground">
                File profiling and VV column mapping will be performed
                by the SDIP ingestion engine in the next processing
                stage.
              </p>
            </div>

            <Button
              variant="outline"
              onClick={resetAll}
              disabled={busy}
            >
              <UploadCloud className="mr-2 h-4 w-4" />
              Upload more
            </Button>
          </div>

          <div className="space-y-3">
            {uploads.map((upload, index) => {
              const Icon = fileIcon(
                upload.type ||
                  upload.file_type ||
                  detectType(upload.filename),
              );

              return (
                <div
                  key={upload.id || index}
                  className="rounded-xl border border-border bg-card p-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
                      <Icon className="h-5 w-5 text-muted-foreground" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {upload.filename ||
                          upload.original_name}
                      </p>

                      <p className="text-xs text-muted-foreground">
                        {formatBytes(
                          upload.file_size ||
                            upload.size ||
                            0,
                        )}{" "}
                        ·{" "}
                        {(
                          upload.file_type ||
                          upload.type ||
                          ""
                        ).toUpperCase()}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                      Uploaded
                    </div>
                  </div>

                  <div className="mt-3 rounded-lg bg-accent/40 px-3 py-2">
                    <p className="text-xs text-muted-foreground">
                      Status:{" "}
                      <span className="font-medium text-foreground">
                        {upload.status || "UPLOADED"}
                      </span>
                    </p>

                    <p className="mt-1 text-xs text-muted-foreground">
                      File ID:{" "}
                      <span className="font-mono">
                        {upload.id}
                      </span>
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-dashed border-border bg-card p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                <Database className="h-4 w-4 text-primary" />
              </div>

              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Ready for SDIP profiling
                </h3>

                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  The files are safely stored and associated with
                  this dataset. The next ingestion stage will inspect
                  the actual CSV/XLSX/XLS/JSON structure, identify
                  available fields, and build the appropriate VV
                  mapping without assuming a fixed schema.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* DONE / SUMMARY                                                     */}
      {/* ------------------------------------------------------------------ */}

      {phase === "done" && results && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <h3 className="mb-3 text-sm font-semibold text-foreground">
              Upload Results
            </h3>

            <div className="space-y-2">
              {results.uploaded.map((file, index) => (
                <div
                  key={file.id || index}
                  className="rounded-lg bg-accent/40 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-medium text-foreground">
                      {file.filename ||
                        file.original_name}
                    </span>

                    <span className="shrink-0 text-emerald-600 dark:text-emerald-400">
                      Uploaded
                    </span>
                  </div>
                </div>
              ))}

              {results.failed.map((file, index) => (
                <div
                  key={`failed-${index}`}
                  className="rounded-lg bg-rose-50 px-3 py-2 dark:bg-rose-950/20"
                >
                  <div className="flex items-start gap-2 text-sm">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />

                    <div>
                      <p className="font-medium text-rose-700 dark:text-rose-400">
                        {file.name}
                      </p>

                      <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                        {file.error}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-3 text-xs text-muted-foreground">
              {results.uploaded_count} file(s) uploaded ·{" "}
              {results.failed_count} failed
            </p>
          </div>

          <Button
            variant="outline"
            onClick={resetAll}
          >
            <RotateCcw className="mr-2 h-4 w-4" />
            Upload more data
          </Button>
        </div>
      )}
    </div>
  );
}