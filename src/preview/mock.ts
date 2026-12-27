/**
 * Stand-in for the Tableau Extensions API inside the preview.
 * Stringified into the sandboxed frame, so it must not reference anything outside itself.
 */
export function installMockTableau(rows: Array<Record<string, unknown>> | null): void {
  type Field = { fieldCaption: string; function?: string };
  const synthetic = (fields: Field[]) =>
    Array.from({ length: 6 }, (_, i) => Object.fromEntries(fields.map((f, j) => [f.fieldCaption, f.function ? (i + 2) * (j + 3) * 137 : `${f.fieldCaption} ${i + 1}`])));
  const ds = {
    id: 'preview-datasource',
    name: 'Preview data (simulated)',
    async queryAsync(query: { fields: Field[] }) {
      const fields = query.fields ?? [];
      const known = rows?.length && fields.every((f) => f.fieldCaption in rows[0]);
      return { data: known ? rows.map((r) => Object.fromEntries(fields.map((f) => [f.fieldCaption, r[f.fieldCaption]]))) : synthetic(fields) };
    },
    async readMetadataAsync() {
      const keys = rows?.length ? Object.keys(rows[0]) : ['Category', 'Region', 'Sales'];
      return { data: keys.map((k) => ({ fieldName: k, fieldCaption: k, dataType: typeof rows?.[0]?.[k] === 'number' ? 'REAL' : 'STRING' })) };
    },
  };
  const list = async () => [ds];
  const settings: Record<string, string> = {};
  const noop = () => () => undefined;
  const worksheet = { name: 'Preview sheet', getDataSourcesAsync: list, addEventListener: noop };
  (window as unknown as Record<string, unknown>).tableau = {
    extensions: {
      initializeAsync: async () => undefined,
      workbook: { getAllDataSourcesAsync: list },
      worksheetContent: { worksheet },
      dashboardContent: { dashboard: { name: 'Preview dashboard', worksheets: [worksheet], addEventListener: noop } },
      settings: { get: (k: string) => settings[k], set: (k: string, v: string) => { settings[k] = v; }, saveAsync: async () => settings, getAll: () => settings },
      environment: { context: 'desktop', mode: 'authoring' },
    },
    TableauEventType: {},
  };
}
