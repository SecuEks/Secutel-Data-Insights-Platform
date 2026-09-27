// @ts-nocheck
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:4000";

const TOKEN_KEY = "sdip_access_token";

const SUPPORTED_FORMATS = {
  pdf: {
    extension: "pdf",
    contentType: "application/pdf",
  },
  xlsx: {
    extension: "xlsx",
    contentType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  },
  csv: {
    extension: "csv",
    contentType: "text/csv",
  },
};

function getAccessToken() {
  return localStorage.getItem(TOKEN_KEY);
}

function getReportId(report) {
  if (!report) {
    throw new Error("No report was provided.");
  }

  const reportId = report.id || report.report_id;

  if (!reportId) {
    throw new Error("The report does not have a valid report ID.");
  }

  return reportId;
}

function getFilenameFromContentDisposition(disposition) {
  if (!disposition) {
    return null;
  }

  const utf8Match = disposition.match(
    /filename\*=UTF-8''([^;]+)/i,
  );

  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return utf8Match[1];
    }
  }

  const quotedMatch = disposition.match(
    /filename="([^"]+)"/i,
  );

  if (quotedMatch?.[1]) {
    return quotedMatch[1];
  }

  const unquotedMatch = disposition.match(
    /filename=([^;]+)/i,
  );

  if (unquotedMatch?.[1]) {
    return unquotedMatch[1].trim();
  }

  return null;
}

function buildFallbackFilename(report, format) {
  const reportName =
    report?.name ||
    report?.report_name ||
    report?.reportName ||
    "SDIP Report";

  const safeName = String(reportName)
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_ .]+|[_ .]+$/g, "");

  return `${safeName || "SDIP_Report"}.${SUPPORTED_FORMATS[format].extension}`;
}

export async function downloadReport(report, format) {
  const normalizedFormat = String(format || "").toLowerCase();

  if (!SUPPORTED_FORMATS[normalizedFormat]) {
    throw new Error(
      `Unsupported export format: ${normalizedFormat || "unknown"}`,
    );
  }

  const reportId = getReportId(report);
  const token = getAccessToken();

  if (!token) {
    throw new Error(
      "Your SDIP session has expired. Please sign in again.",
    );
  }

  const url =
    `${API_BASE_URL}/api/reports/` +
    `${encodeURIComponent(reportId)}/export/` +
    `${encodeURIComponent(normalizedFormat)}`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: SUPPORTED_FORMATS[normalizedFormat].contentType,
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    let message = `Export failed with HTTP ${response.status}.`;

    try {
      const contentType = response.headers.get("content-type") || "";

      if (contentType.includes("application/json")) {
        const body = await response.json();

        if (body?.error) {
          message = body.error;
        } else if (body?.message) {
          message = body.message;
        }
      } else {
        const text = await response.text();

        if (text.trim()) {
          message = text.trim();
        }
      }
    } catch {
      // Keep the HTTP status message if the error body cannot be read.
    }

    if (response.status === 401) {
      message =
        "You are not authenticated for report export. Please sign in again.";
    }

    throw new Error(message);
  }

  const blob = await response.blob();

  if (!blob || blob.size === 0) {
    throw new Error("The server returned an empty file.");
  }

  const filename =
    getFilenameFromContentDisposition(
      response.headers.get("content-disposition"),
    ) || buildFallbackFilename(report, normalizedFormat);

  const objectUrl = window.URL.createObjectURL(blob);

  try {
    const anchor = document.createElement("a");

    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = "none";

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.URL.revokeObjectURL(objectUrl);
  }

  return filename;
}

export function reportErrorMessage(error) {
  if (!error) {
    return "The report could not be produced.";
  }

  if (typeof error === "string") {
    return error;
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (error?.message) {
    return String(error.message);
  }

  if (error?.error) {
    return String(error.error);
  }

  return "The report could not be produced.";
}