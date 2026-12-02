// @ts-nocheck
import React, { useEffect, useMemo, useState } from "react";
import { Plus, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createUuidV4 } from "@/lib/uuid";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const OUTPUTS = ["TABLE", "BAR", "COLUMN", "PIE"];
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
    datasetName: "",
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
  return `CUSTOM_${slug || "REPORT"}_${createUuidV4().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

export default function ReportFamiliesSettings({
  families: savedFamilies = [],
  ruleSources = [],
  isLoading,
  loadError,
  saving,
  onSave,
  onCreateDataset,
  onConfigureDatasets,
}) {
  const [familyList, setFamilyList] = useState(savedFamilies);
  const [draft, setDraft] = useState(emptyFamily);
  const [editingId, setEditingId] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);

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
    !rule.field.trim() ||
    (!["is_empty", "is_not_empty"].includes(rule.operator) && !rule.value.trim()) ||
    (["greater_than", "less_than"].includes(rule.operator) && !Number.isFinite(Number(rule.value))),
  );

  const startNew = () => {
    setDraft(emptyFamily());
    setEditingId("");
    setIsFormOpen(true);
  };

  const editFamily = (family) => {
    const datasetName = datasets.find((dataset) => dataset.id === family.datasetId)?.name || family.datasetId;
    setDraft({
      ...family,
      datasetName,
      rules: (family.rules || []).map((rule) => ({ ...rule })),
      visualisations: [...(family.visualisations || ["TABLE"])],
    });
    setEditingId(family.id);
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setDraft(emptyFamily());
    setEditingId("");
    setIsFormOpen(false);
  };

  const updateDraft = (changes) => setDraft((current) => ({ ...current, ...changes }));

  const updateRule = (index, changes) => updateDraft({
    rules: draft.rules.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, ...changes } : rule),
  });

  const handleSave = async () => {
    if (!draft.name.trim() || !draft.datasetName.trim() || !draft.groupBy.trim() || !draft.visualisations.length) return;
    if (draft.aggregation === "SUM" && !draft.measure) return;
    if (hasInvalidRule) return;

    let datasetId = draft.datasetId;
    const expectedColumns = [...new Set([
      draft.groupBy,
      ...(draft.aggregation === "SUM" && draft.measure ? [draft.measure] : []),
      ...draft.rules.map((rule) => rule.field),
    ].map((column) => column.trim()).filter(Boolean))];
    if (!datasetId) {
      const dataset = await onCreateDataset({
        name: draft.datasetName.trim(),
        expectedColumns,
      });
      if (!dataset?.id) return;
      datasetId = dataset.id;
    }

    const id = editingId || familyId(draft.name);
    const { datasetName, ...familyDraft } = draft;
    const family = {
      ...familyDraft,
      id,
      datasetId,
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
      setDraft({ ...family, datasetName: datasetName.trim() });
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
        Define a report family before uploading data. Type the dataset, worksheet, and column names; a new dataset is created when you save if the dataset name is not already configured.
        </p>
      </div>

      {isLoading ? <p className="text-sm text-muted-foreground">Loading report families and available columns…</p> : null}
      {loadError ? <p role="alert" className="text-sm text-destructive">Could not load report family settings: {loadError.message}</p> : null}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="font-medium">Configured families</h4>
          {!isFormOpen ? (
            <Button type="button" variant="outline" onClick={startNew} disabled={isLoading || saving}>
              <Plus className="mr-2 h-4 w-4" /> Add report family
            </Button>
          ) : null}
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

      {!isLoading && !loadError && datasets.length === 0 ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 p-4">
          <p className="text-sm text-muted-foreground">
            You can type a new dataset and its report columns in the form below; saving creates the dataset. Or configure datasets first in Settings &gt; Datasets.
          </p>
          <Button type="button" variant="outline" onClick={onConfigureDatasets}>
            Configure datasets
          </Button>
        </div>
      ) : null}

      {isFormOpen ? <div className="space-y-5 rounded-lg border border-border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="font-medium">{editingId ? "Edit report family" : "New report family"}</h4>
            <p className="mt-1 text-xs text-muted-foreground">Family names and rules are saved on the server and shared by report generation, preview, history, and export.</p>
          </div>
          <Button type="button" size="sm" variant="ghost" onClick={closeForm}>Cancel</Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="report-family-name">Report family name</Label>
            <Input id="report-family-name" value={draft.name} onChange={(event) => updateDraft({ name: event.target.value })} placeholder="e.g. ATM Availability" maxLength={120} />
            <p className="text-xs text-muted-foreground">This name appears as the report type. Each generated report can have its own title.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="report-family-dataset">Source dataset</Label>
            <Input
              id="report-family-dataset"
              list="report-family-datasets"
              value={draft.datasetName}
              onChange={(event) => {
                const datasetName = event.target.value;
                const match = datasets.find((dataset) => dataset.name.toLowerCase() === datasetName.trim().toLowerCase());
                updateDraft({
                  datasetName,
                  datasetId: match?.id || "",
                });
              }}
              placeholder="Type a dataset name"
              maxLength={120}
              disabled={isLoading}
            />
            <datalist id="report-family-datasets">
              {datasets.map((dataset) => <option key={dataset.id} value={dataset.name} />)}
            </datalist>
          </div>
          <div className="space-y-2">
            <Label htmlFor="report-family-worksheet">Worksheet</Label>
            <Input
              id="report-family-worksheet"
              list="report-family-worksheets"
              value={draft.sheetName || ""}
              onChange={(event) => updateDraft({ sheetName: event.target.value || null })}
              placeholder="Optional; blank uses all worksheets"
              maxLength={180}
            />
            <datalist id="report-family-worksheets">
              {sheets.map((sheet) => <option key={sheet} value={sheet} />)}
            </datalist>
          </div>
          <div className="space-y-2">
            <Label htmlFor="report-family-group-by">Group rows by</Label>
            <Input
              id="report-family-group-by"
              list="report-family-columns"
              value={draft.groupBy}
              onChange={(event) => updateDraft({ groupBy: event.target.value })}
              placeholder="Type a column name"
              maxLength={120}
            />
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
                <Input
                  id="report-family-measure"
                  list="report-family-columns"
                  value={draft.measure || ""}
                  onChange={(event) => updateDraft({ measure: event.target.value || null })}
                  placeholder="Type a numeric column name"
                  maxLength={120}
                />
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
            })} disabled={!draft.datasetName.trim()}>
              <Plus className="mr-2 h-4 w-4" /> Add rule
            </Button>
          </div>
          {draft.rules.map((rule, index) => (
            <div key={`${index}-${rule.field}`} className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr_auto] lg:items-end">
              <div className="space-y-2">
              <Label htmlFor={`report-family-rule-column-${index}`}>Column</Label>
              <Input
                id={`report-family-rule-column-${index}`}
                list="report-family-columns"
                value={rule.field}
                onChange={(event) => updateRule(index, { field: event.target.value })}
                placeholder="Type a column name"
                maxLength={120}
              />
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
          <datalist id="report-family-columns">
            {columns.map((column) => <option key={column} value={column} />)}
          </datalist>
          {hasInvalidRule ? <p role="alert" className="text-sm text-destructive">Complete each rule column and value; numeric comparisons require a valid number.</p> : null}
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
          saving || isLoading || !draft.name.trim() || !draft.datasetName.trim() || !draft.groupBy.trim() ||
          !draft.visualisations.length || hasInvalidRule || (draft.aggregation === "SUM" && !draft.measure)
        }>
          <Save className="mr-2 h-4 w-4" /> {saving ? "Saving…" : "Save report family"}
        </Button>
      </div> : null}
    </div>
  );
}
