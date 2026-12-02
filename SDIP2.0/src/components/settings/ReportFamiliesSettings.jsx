// @ts-nocheck
import React, { useEffect, useMemo, useState } from "react";
import { Plus, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const OUTPUTS = ["TABLE", "BAR", "COLUMN", "PIE"];
const ALL_WORKSHEETS = "__sdip_all_worksheets__";
const OPERATORS = [
  ["contains", "Contains"],
  ["not_contains", "Does not contain"],
  ["equals", "Equals"],
  ["not_equals", "Does not equal"],
  ["greater_than", "Greater than"],
  ["less_than", "Less than"],
  ["is_empty", "Is empty"],
  ["is_not_empty", "Is not empty"],
];

function emptyFamily() {
  return {
    id: "",
    name: "",
    datasetId: "",
    sheetName: null,
    groupBy: "",
    aggregation: "COUNT",
    measure: null,
    rules: [],
    visualisations: ["TABLE", "BAR"],
    enabled: true,
  };
}

function familyId(name) {
  const slug = name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30);
  return `CUSTOM_${slug || "REPORT"}_${crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

export default function ReportFamiliesSettings({
  families: savedFamilies = [],
  ruleSources = [],
  isLoading,
  loadError,
  saving,
  onSave,
}) {
  const [familyList, setFamilyList] = useState(savedFamilies);
  const [draft, setDraft] = useState(emptyFamily);
  const [editingId, setEditingId] = useState("");

  useEffect(() => {
    setFamilyList(savedFamilies);
  }, [savedFamilies]);

  const datasets = useMemo(() => [...new Map(
    ruleSources
      .filter((source) => source.datasetId && source.columns?.length)
      .map((source) => [source.datasetId, {
        id: source.datasetId,
        name: source.datasetName || source.datasetId,
      }]),
  ).values()].sort((a, b) => a.name.localeCompare(b.name)), [ruleSources]);

  const sheets = useMemo(() => [...new Set(
    ruleSources
      .filter((source) => source.datasetId === draft.datasetId && source.sheetName)
      .map((source) => source.sheetName),
  )].sort((a, b) => a.localeCompare(b)), [ruleSources, draft.datasetId]);

  const columns = useMemo(() => [...new Set(
    ruleSources
      .filter((source) =>
        source.datasetId === draft.datasetId &&
        (!draft.sheetName || source.sheetName === draft.sheetName),
      )
      .flatMap((source) => source.columns || []),
  )].sort((a, b) => a.localeCompare(b)), [ruleSources, draft.datasetId, draft.sheetName]);
  const hasInvalidRule = draft.rules.some((rule) =>
    (!["is_empty", "is_not_empty"].includes(rule.operator) && !rule.value.trim()) ||
    (["greater_than", "less_than"].includes(rule.operator) && !Number.isFinite(Number(rule.value))),
  );

  const startNew = () => {
    setDraft(emptyFamily());
    setEditingId("");
  };

  const editFamily = (family) => {
    setDraft({
      ...family,
      rules: (family.rules || []).map((rule) => ({ ...rule })),
      visualisations: [...(family.visualisations || ["TABLE"])],
    });
    setEditingId(family.id);
  };

  const updateDraft = (changes) => setDraft((current) => ({ ...current, ...changes }));

  const updateRule = (index, changes) => updateDraft({
    rules: draft.rules.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, ...changes } : rule),
  });

  const handleSave = async () => {
    if (!draft.name.trim() || !draft.datasetId || !draft.groupBy || !draft.visualisations.length) return;
    if (draft.aggregation === "SUM" && !draft.measure) return;
    if (hasInvalidRule) return;

    const id = editingId || familyId(draft.name);
    const family = {
      ...draft,
      id,
      name: draft.name.trim(),
      measure: draft.aggregation === "SUM" ? draft.measure : null,
      rules: draft.rules.map((rule) => ({
        ...rule,
        value: ["is_empty", "is_not_empty"].includes(rule.operator) ? "" : rule.value,
      })),
    };
    const nextFamilies = editingId
      ? familyList.map((item) => item.id === editingId ? family : item)
      : [...familyList, family];
    if (await onSave(nextFamilies)) {
      setFamilyList(nextFamilies);
      setEditingId(id);
      setDraft(family);
    }
  };

  const toggleOutput = (output) => {
    let visualisations = draft.visualisations.includes(output)
      ? draft.visualisations.filter((item) => item !== output)
      : [...draft.visualisations, output];
    if (output === "BAR" || output === "COLUMN") {
      visualisations = visualisations.filter((item) => item !== (output === "BAR" ? "COLUMN" : "BAR"));
    }
    updateDraft({ visualisations });
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h3 className="text-lg font-medium">Report Families</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Name a reusable report type, choose its uploaded data columns, define row rules, and select how results appear. Active families are available in Report Builder and use the standard PDF, Excel, and CSV exports.
        </p>
      </div>

      {isLoading ? <p className="text-sm text-muted-foreground">Loading report families and available columns…</p> : null}
      {loadError ? <p role="alert" className="text-sm text-destructive">Could not load report family settings: {loadError.message}</p> : null}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="font-medium">Configured families</h4>
          <Button type="button" variant="outline" onClick={startNew} disabled={isLoading || saving}>
            <Plus className="mr-2 h-4 w-4" /> Add report family
          </Button>
        </div>
        {familyList.length === 0 ? (
          <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
            No custom report families yet. Add one to make a new report type available throughout the system.
          </p>
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border">
            {familyList.map((family) => (
              <div key={family.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div>
                  <div className="font-medium">{family.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {datasets.find((dataset) => dataset.id === family.datasetId)?.name || family.datasetId}
                    {family.sheetName ? ` · ${family.sheetName}` : ""}
                    {" · "}
                    {family.enabled ? "Active" : "Inactive"}
                  </div>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={() => editFamily(family)}>Edit</Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-5 rounded-lg border border-border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="font-medium">{editingId ? "Edit report family" : "New report family"}</h4>
            <p className="mt-1 text-xs text-muted-foreground">Family names and rules are saved on the server and shared by report generation, preview, history, and export.</p>
          </div>
          {editingId ? <Button type="button" size="sm" variant="ghost" onClick={startNew}>New family</Button> : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="report-family-name">Report family name</Label>
            <Input id="report-family-name" value={draft.name} onChange={(event) => updateDraft({ name: event.target.value })} placeholder="e.g. ATM Availability" maxLength={120} />
            <p className="text-xs text-muted-foreground">This name appears as the report type. Each generated report can have its own title.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="report-family-dataset">Source dataset</Label>
            <Select
              value={draft.datasetId}
              onValueChange={(datasetId) => {
                const source = ruleSources.find((item) => item.datasetId === datasetId && item.columns?.length);
                updateDraft({
                  datasetId,
                  sheetName: source?.sheetName || null,
                  groupBy: source?.columns?.[0] || "",
                  measure: source?.columns?.[0] || null,
                  rules: [],
                });
              }}
              disabled={isLoading || datasets.length === 0}
            >
              <SelectTrigger id="report-family-dataset">
                <SelectValue placeholder="Select a processed dataset" />
              </SelectTrigger>
              <SelectContent>
                {datasets.map((dataset) => (
                  <SelectItem key={dataset.id} value={dataset.id}>{dataset.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!isLoading && !loadError && datasets.length === 0 ? (
              <p role="status" className="text-xs text-muted-foreground">
                Upload and process a data file with column headers to configure report rules.
              </p>
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="report-family-worksheet">Worksheet</Label>
            <Select
              value={draft.sheetName || ALL_WORKSHEETS}
              onValueChange={(value) => {
                const sheetName = value === ALL_WORKSHEETS ? null : value;
                const nextColumns = [...new Set(ruleSources
                  .filter((source) => source.datasetId === draft.datasetId && (!sheetName || source.sheetName === sheetName))
                  .flatMap((source) => source.columns || []))].sort();
                updateDraft({
                  sheetName,
                  groupBy: nextColumns.includes(draft.groupBy) ? draft.groupBy : nextColumns[0] || "",
                  measure: nextColumns.includes(draft.measure) ? draft.measure : nextColumns[0] || null,
                  rules: [],
                });
              }}
              disabled={!draft.datasetId}
            >
              <SelectTrigger id="report-family-worksheet">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_WORKSHEETS}>All worksheets</SelectItem>
                {sheets.map((sheet) => <SelectItem key={sheet} value={sheet}>{sheet}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="report-family-group-by">Group rows by</Label>
            <Select value={draft.groupBy} onValueChange={(groupBy) => updateDraft({ groupBy })} disabled={!columns.length}>
              <SelectTrigger id="report-family-group-by">
                <SelectValue placeholder="Select a column" />
              </SelectTrigger>
              <SelectContent>
                {!columns.includes(draft.groupBy) && draft.groupBy ? <SelectItem value={draft.groupBy}>{draft.groupBy} (saved column)</SelectItem> : null}
                {columns.map((column) => <SelectItem key={column} value={column}>{column}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="report-family-calculation">Calculation</Label>
            <Select value={draft.aggregation} onValueChange={(aggregation) => updateDraft({ aggregation, measure: aggregation === "COUNT" ? null : columns[0] || null })}>
              <SelectTrigger id="report-family-calculation">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="COUNT">Count matching records</SelectItem>
                <SelectItem value="SUM">Sum a numeric column</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {draft.aggregation === "SUM" ? (
            <div className="space-y-2">
              <Label htmlFor="report-family-measure">Numeric column to sum</Label>
              <Select value={draft.measure || ""} onValueChange={(measure) => updateDraft({ measure })} disabled={!columns.length}>
                <SelectTrigger id="report-family-measure">
                  <SelectValue placeholder="Select a column" />
                </SelectTrigger>
                <SelectContent>
                  {!columns.includes(draft.measure) && draft.measure ? <SelectItem value={draft.measure}>{draft.measure} (saved column)</SelectItem> : null}
                  {columns.map((column) => <SelectItem key={column} value={column}>{column}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>

        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Label>Business rules</Label>
              <p className="mt-1 text-xs text-muted-foreground">All rules must match. Include rules keep matching rows; exclude rules remove matching rows.</p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => updateDraft({
              rules: [...draft.rules, {
                field: columns[0] || "",
                operator: "contains",
                value: "",
                action: "exclude",
              }],
            })} disabled={!columns.length}>
              <Plus className="mr-2 h-4 w-4" /> Add rule
            </Button>
          </div>
          {draft.rules.map((rule, index) => (
            <div key={`${index}-${rule.field}`} className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr_auto] lg:items-end">
              <div className="space-y-2">
              <Label htmlFor={`report-family-rule-column-${index}`}>Column</Label>
              <Select value={rule.field} onValueChange={(field) => updateRule(index, { field })}>
                <SelectTrigger id={`report-family-rule-column-${index}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {!columns.includes(rule.field) && rule.field ? <SelectItem value={rule.field}>{rule.field} (saved column)</SelectItem> : null}
                  {columns.map((column) => <SelectItem key={column} value={column}>{column}</SelectItem>)}
                </SelectContent>
              </Select>
              </div>
              <div className="space-y-2">
              <Label htmlFor={`report-family-rule-operator-${index}`}>Condition</Label>
              <Select value={rule.operator} onValueChange={(operator) => updateRule(index, { operator, value: ["is_empty", "is_not_empty"].includes(operator) ? "" : rule.value })}>
                <SelectTrigger id={`report-family-rule-operator-${index}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OPERATORS.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor={`report-family-rule-value-${index}`}>Value</Label>
                <Input id={`report-family-rule-value-${index}`} value={rule.value} disabled={["is_empty", "is_not_empty"].includes(rule.operator)} onChange={(event) => updateRule(index, { value: event.target.value })} placeholder={["greater_than", "less_than"].includes(rule.operator) ? "Number" : "Match value"} />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`report-family-rule-action-${index}`}>Action</Label>
                <Select value={rule.action} onValueChange={(action) => updateRule(index, { action })}>
                  <SelectTrigger id={`report-family-rule-action-${index}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="include">Include matching</SelectItem>
                    <SelectItem value="exclude">Exclude matching</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button type="button" size="sm" variant="ghost" onClick={() => updateDraft({ rules: draft.rules.filter((_, ruleIndex) => ruleIndex !== index) })}>Remove</Button>
            </div>
          ))}
          {hasInvalidRule ? <p role="alert" className="text-sm text-destructive">Complete each rule value; numeric comparisons require a valid number.</p> : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-4">
          <div className="mr-2">
            <Label>Output</Label>
            <p className="text-xs text-muted-foreground">Choose the table and charts shown in the report.</p>
          </div>
          {OUTPUTS.map((output) => (
            <label key={output} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={draft.visualisations.includes(output)} onChange={() => toggleOutput(output)} />
              {output === "TABLE" ? "Table" : output === "BAR" ? "Bar chart" : output === "COLUMN" ? "Column chart" : "Pie chart"}
            </label>
          ))}
          <label className="ml-auto flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.enabled} onChange={(event) => updateDraft({ enabled: event.target.checked })} />
            Active in Report Builder
          </label>
        </div>

        <Button type="button" onClick={handleSave} disabled={
          saving || isLoading || !draft.name.trim() || !draft.datasetId || !draft.groupBy ||
          !draft.visualisations.length || hasInvalidRule || (draft.aggregation === "SUM" && !draft.measure)
        }>
          <Save className="mr-2 h-4 w-4" /> {saving ? "Saving…" : "Save report family"}
        </Button>
      </div>
    </div>
  );
}
